import { dbAll, dbGet, dbRun } from "../../shared/database";
import { GeofenceModel, GeofenceType, GeoPoint } from "./geofences.domain";

export interface GeofenceRow {
  id: string;
  child_id: string;
  name: string;
  type: GeofenceType;
  center_lat: number | null;
  center_lng: number | null;
  radius_meters: number | null;
  points_json: string | null;
  active_start_utc: string | null;
  active_end_utc: string | null;
  is_active: number;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface GeofenceAuditRow {
  id: string;
  geofence_id: string;
  child_id: string;
  parent_id: string;
  action: string;
  details_json: string;
  created_at_utc: string;
}

export function rowToGeofenceModel(row: GeofenceRow): GeofenceModel {
  let points: GeoPoint[] | null = null;
  if (row.points_json) {
    try {
      points = JSON.parse(row.points_json) as GeoPoint[];
    } catch {
      points = null;
    }
  }
  return {
    id: row.id,
    childId: row.child_id,
    name: row.name,
    type: row.type,
    centerLat: row.center_lat,
    centerLng: row.center_lng,
    radiusMeters: row.radius_meters,
    points,
    activeStartUtc: row.active_start_utc,
    activeEndUtc: row.active_end_utc,
    isActive: row.is_active === 1,
  };
}

export const geofencesRepository = {
  listByChild(childId: string): GeofenceRow[] {
    return dbAll<GeofenceRow>(
      "SELECT * FROM geofences WHERE child_id = ? ORDER BY created_at_utc ASC",
      [childId]
    );
  },

  findByIdAndChild(geofenceId: string, childId: string): GeofenceRow | null {
    return dbGet<GeofenceRow>(
      "SELECT * FROM geofences WHERE id = ? AND child_id = ?",
      [geofenceId, childId]
    );
  },

  create(input: {
    id: string;
    childId: string;
    name: string;
    type: GeofenceType;
    centerLat: number | null;
    centerLng: number | null;
    radiusMeters: number | null;
    pointsJson: string | null;
    activeStartUtc: string | null;
    activeEndUtc: string | null;
    isActive: boolean;
    nowUtc: string;
  }): void {
    dbRun(
      `INSERT INTO geofences (
        id, child_id, name, type, center_lat, center_lng, radius_meters,
        points_json, active_start_utc, active_end_utc, is_active, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.id,
        input.childId,
        input.name,
        input.type,
        input.centerLat,
        input.centerLng,
        input.radiusMeters,
        input.pointsJson,
        input.activeStartUtc,
        input.activeEndUtc,
        input.isActive ? 1 : 0,
        input.nowUtc,
        input.nowUtc,
      ]
    );
  },

  update(input: {
    id: string;
    name: string;
    type: GeofenceType;
    centerLat: number | null;
    centerLng: number | null;
    radiusMeters: number | null;
    pointsJson: string | null;
    activeStartUtc: string | null;
    activeEndUtc: string | null;
    isActive: boolean;
    updatedAtUtc: string;
  }): void {
    dbRun(
      `UPDATE geofences SET
        name = ?, type = ?, center_lat = ?, center_lng = ?, radius_meters = ?,
        points_json = ?, active_start_utc = ?, active_end_utc = ?, is_active = ?, updated_at_utc = ?
       WHERE id = ?`,
      [
        input.name,
        input.type,
        input.centerLat,
        input.centerLng,
        input.radiusMeters,
        input.pointsJson,
        input.activeStartUtc,
        input.activeEndUtc,
        input.isActive ? 1 : 0,
        input.updatedAtUtc,
        input.id,
      ]
    );
  },

  deleteById(id: string): void {
    dbRun("DELETE FROM geofences WHERE id = ?", [id]);
  },

  appendAuditLog(entry: {
    id: string;
    geofenceId: string;
    childId: string;
    parentId: string;
    action: string;
    detailsJson: string;
    createdAtUtc: string;
  }): void {
    dbRun(
      `INSERT INTO geofence_audit_logs (id, geofence_id, child_id, parent_id, action, details_json, created_at_utc)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.geofenceId,
        entry.childId,
        entry.parentId,
        entry.action,
        entry.detailsJson,
        entry.createdAtUtc,
      ]
    );
  },

  listAuditByChild(childId: string, limit = 50): GeofenceAuditRow[] {
    return dbAll<GeofenceAuditRow>(
      "SELECT * FROM geofence_audit_logs WHERE child_id = ? ORDER BY created_at_utc DESC LIMIT ?",
      [childId, limit]
    );
  },
};
