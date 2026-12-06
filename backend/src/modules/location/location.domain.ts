export const LOCATION_POLICY = {
  MAX_ACCEPTABLE_ACCURACY_METERS: 100, // SR2
  NEAR_EDGE_METERS: 100, // Q6: <= 100m triggers 2s mode
  NO_FIX_ALERT_SEC: 60, // SR2: no valid fix > 60s
  OFFLINE_ALERT_SEC: 600, // O2: offline > 10 min
  LOW_BATTERY_THRESHOLD: 20, // SR1
  CRITICAL_BATTERY_THRESHOLD: 10, // SR1
  ALERT_COOLDOWN_MS: 60_000,
  BATTERY_COOLDOWN_MS: 15 * 60_000,
} as const;

export type ZoneStatus =
  | "SAFE"
  | "NEAR_EDGE"
  | "OUTSIDE"
  | "LOW_ACCURACY"
  | "NO_GEOFENCE"
  | "UNKNOWN";

/**
 * S4: Rejects stale or out-of-order updates by timestamp and sequence number,
 * while permitting clean app restarts where timestamp advances even if sequence resets to 1.
 */
export function isStaleUpdate(
  incomingTsMs: number,
  incomingSeq: number,
  lastTsMs: number | null,
  lastSeq: number
): boolean {
  if (lastTsMs === null || !Number.isFinite(lastTsMs)) {
    return false;
  }
  if (incomingTsMs < lastTsMs) {
    return true;
  }
  if (incomingTsMs === lastTsMs && incomingSeq <= lastSeq) {
    return true;
  }
  return false;
}

/**
 * Computes the server-authoritative sampling interval:
 *  1) 2s non-negotiable when near edge (overrides parent setting & low battery)
 *  2) 30s power-saving when battery < 10% (SR1)
 *  3) Parent's manual interval (2..60s) if configured
 *  4) 10s default (Q6)
 */
export function computeRecommendedIntervalSec(
  nearEdge: boolean,
  batteryPercent: number,
  parentManualIntervalSec?: number | null
): number {
  if (nearEdge) return 2;
  if (
    batteryPercent >= 0 &&
    batteryPercent < LOCATION_POLICY.CRITICAL_BATTERY_THRESHOLD
  ) {
    return 30;
  }
  if (
    typeof parentManualIntervalSec === "number" &&
    Number.isFinite(parentManualIntervalSec) &&
    parentManualIntervalSec >= 2 &&
    parentManualIntervalSec <= 60
  ) {
    return Math.round(parentManualIntervalSec);
  }
  return 10;
}

export function isCooldownElapsed(
  lastAlertUtc: string | null,
  cooldownMs: number,
  nowMs = Date.now()
): boolean {
  if (!lastAlertUtc) return true;
  const lastMs = new Date(lastAlertUtc).getTime();
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs >= cooldownMs;
}
