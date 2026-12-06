export type GeofenceType = "CIRCLE" | "POLYGON_4";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface GeofenceModel {
  id: string;
  childId: string;
  name: string;
  type: GeofenceType;
  centerLat: number | null;
  centerLng: number | null;
  radiusMeters: number | null;
  points: GeoPoint[] | null;
  activeStartUtc: string | null;
  activeEndUtc: string | null;
  isActive: boolean;
}

export const GEOFENCE_POLICY = {
  MIN_RADIUS_METERS: 50, // O1
  MAX_RADIUS_METERS: 2000, // O1
  EDGE_TOLERANCE_METERS: 5, // S1 boundary tolerance
} as const;

const EARTH_RADIUS_METERS = 6_371_000;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function validateGeofenceInput(input: {
  name?: string;
  type?: string;
  centerLat?: number | null;
  centerLng?: number | null;
  radiusMeters?: number | null;
  points?: GeoPoint[] | null;
  activeStartUtc?: string | null;
  activeEndUtc?: string | null;
}): string | null {
  const name = (input.name || "").trim();
  if (name.length < 1 || name.length > 80) {
    return "Geofence name must be 1-80 characters.";
  }

  if (input.type !== "CIRCLE" && input.type !== "POLYGON_4") {
    return "Geofence type must be CIRCLE or POLYGON_4.";
  }

  if (input.type === "CIRCLE") {
    if (!isValidCoordinate(input.centerLat, input.centerLng)) {
      return "Valid centerLat and centerLng are required for a circular area.";
    }
    if (
      typeof input.radiusMeters !== "number" ||
      !Number.isFinite(input.radiusMeters) ||
      input.radiusMeters < GEOFENCE_POLICY.MIN_RADIUS_METERS ||
      input.radiusMeters > GEOFENCE_POLICY.MAX_RADIUS_METERS
    ) {
      return `Radius must be between ${GEOFENCE_POLICY.MIN_RADIUS_METERS} and ${GEOFENCE_POLICY.MAX_RADIUS_METERS} meters (O1).`;
    }
  } else {
    if (!Array.isArray(input.points) || input.points.length !== 4) {
      return "A four-point area must contain exactly 4 points.";
    }
    for (const pt of input.points) {
      if (!pt || !isValidCoordinate(pt.lat, pt.lng)) {
        return "All 4 polygon points must have valid lat/lng coordinates.";
      }
    }
  }

  const start = input.activeStartUtc?.trim() || null;
  const end = input.activeEndUtc?.trim() || null;
  if ((start && !end) || (!start && end)) {
    return "Both activeStartUtc and activeEndUtc must be provided together (HH:MM).";
  }
  if (start && end) {
    if (!TIME_HHMM_REGEX.test(start) || !TIME_HHMM_REGEX.test(end)) {
      return "Active hours must be in 24-hour UTC HH:MM format (e.g., 07:00 to 18:00).";
    }
  }

  return null;
}

/** Calculates great-circle distance in meters between two WGS84 coordinates. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Checks whether [nowUtc] falls inside [startHHmm, endHHmm) in UTC.
 * Correctly handles overnight midnight wraparound (e.g., 23:00 to 06:00 per S1).
 */
export function isTimeWithinActiveWindowUtc(
  nowUtc: Date,
  startHHmm?: string | null,
  endHHmm?: string | null
): boolean {
  if (!startHHmm || !endHHmm) return true;
  const startMatch = TIME_HHMM_REGEX.exec(startHHmm);
  const endMatch = TIME_HHMM_REGEX.exec(endHHmm);
  if (!startMatch || !endMatch) return true;

  const startMin = Number(startMatch[1]) * 60 + Number(startMatch[2]);
  const endMin = Number(endMatch[1]) * 60 + Number(endMatch[2]);
  if (startMin === endMin) return true;

  const currentMin = nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes();
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight window across midnight UTC
  return currentMin >= startMin || currentMin < endMin;
}

function pointInPolygonRayCast(lat: number, lng: number, poly: GeoPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lng;
    const yi = poly[i].lat;
    const xj = poly[j].lng;
    const yj = poly[j].lat;

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointToSegmentMeters(
  refLat: number,
  refLng: number,
  a: GeoPoint,
  b: GeoPoint
): number {
  const metersPerDegLat = 111_320;
  const metersPerDegLng =
    111_320 * Math.max(0.01, Math.cos((refLat * Math.PI) / 180));

  const ax = (a.lng - refLng) * metersPerDegLng;
  const ay = (a.lat - refLat) * metersPerDegLat;
  const bx = (b.lng - refLng) * metersPerDegLng;
  const by = (b.lat - refLat) * metersPerDegLat;

  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) {
    return Math.hypot(ax, ay);
  }
  const t = Math.max(0, Math.min(1, -(ax * abx + ay * aby) / lenSq));
  const closestX = ax + t * abx;
  const closestY = ay + t * aby;
  return Math.hypot(closestX, closestY);
}

export interface SingleGeofenceEval {
  geofenceId: string;
  geofenceName: string;
  isInside: boolean;
  distanceToEdgeMeters: number;
}

/** Evaluates a point against a single circular or 4-point polygon geofence. */
export function evaluatePointAgainstGeofence(
  lat: number,
  lng: number,
  geofence: GeofenceModel,
  edgeToleranceMeters = GEOFENCE_POLICY.EDGE_TOLERANCE_METERS
): SingleGeofenceEval {
  if (
    geofence.type === "CIRCLE" &&
    geofence.centerLat !== null &&
    geofence.centerLng !== null &&
    geofence.radiusMeters !== null
  ) {
    const distFromCenter = haversineMeters(
      lat,
      lng,
      geofence.centerLat,
      geofence.centerLng
    );
    const isInside = distFromCenter <= geofence.radiusMeters + edgeToleranceMeters;
    const distanceToEdgeMeters = Math.abs(geofence.radiusMeters - distFromCenter);
    return {
      geofenceId: geofence.id,
      geofenceName: geofence.name,
      isInside,
      distanceToEdgeMeters,
    };
  }

  const pts = geofence.points || [];
  if (pts.length < 3) {
    return {
      geofenceId: geofence.id,
      geofenceName: geofence.name,
      isInside: false,
      distanceToEdgeMeters: Infinity,
    };
  }

  let minEdgeDist = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const next = pts[(i + 1) % pts.length];
    const dist = pointToSegmentMeters(lat, lng, pts[i], next);
    if (dist < minEdgeDist) minEdgeDist = dist;
  }

  const rayInside = pointInPolygonRayCast(lat, lng, pts);
  const isInside = rayInside || minEdgeDist <= edgeToleranceMeters;

  return {
    geofenceId: geofence.id,
    geofenceName: geofence.name,
    isInside,
    distanceToEdgeMeters: minEdgeDist,
  };
}

export interface ChildGeofencesEval {
  hasActiveGeofences: boolean;
  isInsideAny: boolean;
  minDistanceToEdgeMeters: number | null;
  nearestGeofenceName: string | null;
}

/** Evaluates all active geofences for a child at [nowUtc]. */
export function evaluateChildGeofences(
  lat: number,
  lng: number,
  geofences: GeofenceModel[],
  nowUtc = new Date()
): ChildGeofencesEval {
  const active = geofences.filter(
    (g) =>
      g.isActive &&
      isTimeWithinActiveWindowUtc(nowUtc, g.activeStartUtc, g.activeEndUtc)
  );

  if (active.length === 0) {
    return {
      hasActiveGeofences: false,
      isInsideAny: true,
      minDistanceToEdgeMeters: null,
      nearestGeofenceName: null,
    };
  }

  const evals = active.map((g) => evaluatePointAgainstGeofence(lat, lng, g));
  const insideOnes = evals.filter((e) => e.isInside);

  if (insideOnes.length > 0) {
    // Best safety margin among safe zones the child is currently inside
    const bestMargin = insideOnes.reduce((best, curr) =>
      curr.distanceToEdgeMeters > best.distanceToEdgeMeters ? curr : best
    );
    return {
      hasActiveGeofences: true,
      isInsideAny: true,
      minDistanceToEdgeMeters: Number(bestMargin.distanceToEdgeMeters.toFixed(2)),
      nearestGeofenceName: bestMargin.geofenceName,
    };
  }

  const nearest = evals.reduce((prev, curr) =>
    curr.distanceToEdgeMeters < prev.distanceToEdgeMeters ? curr : prev
  );
  return {
    hasActiveGeofences: true,
    isInsideAny: false,
    minDistanceToEdgeMeters: Number(nearest.distanceToEdgeMeters.toFixed(2)),
    nearestGeofenceName: nearest.geofenceName,
  };
}
