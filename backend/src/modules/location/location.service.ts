import { config } from "../../config";
import { generateId } from "../../shared/crypto";
import { AppError } from "../../shared/errors";
import { eventBus } from "../../shared/eventBus";
import { sseHub } from "../../shared/sseHub";
import { childrenRepository } from "../children/children.repository";
import { childrenService } from "../children/children.service";
import {
  evaluateChildGeofences,
  isValidCoordinate,
} from "../geofences/geofences.domain";
import { geofencesService } from "../geofences/geofences.service";
import {
  computeRecommendedIntervalSec,
  isCooldownElapsed,
  isStaleUpdate,
  LOCATION_POLICY,
  ZoneStatus,
} from "./location.domain";
import { locationRepository } from "./location.repository";

export interface IncomingLocationPayload {
  deviceId?: string;
  sequenceNumber?: number;
  timestampUtc?: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  altitudeMeters?: number;
  speedMps?: number;
  provider?: string;
  batteryPercent?: number;
  samplingIntervalSec?: number;
}

export const locationService = {
  ingestLocation(
    payload: IncomingLocationPayload,
    deviceTokenHeader?: string
  ) {
    const deviceId = (payload.deviceId || "").trim();
    if (!deviceId) {
      throw new AppError(400, "deviceId is required.");
    }
    if (!isValidCoordinate(payload.latitude, payload.longitude)) {
      throw new AppError(400, "Valid latitude and longitude are required.");
    }

    const child = childrenRepository.findByDeviceId(deviceId);
    if (!child) {
      throw new AppError(
        404,
        `Device "${deviceId}" is not registered. Add this child in the Parent Web UI first.`
      );
    }

    // SEC3: Optional strict device token verification
    if (
      config.REQUIRE_DEVICE_TOKEN &&
      (!deviceTokenHeader || deviceTokenHeader !== child.device_token)
    ) {
      throw new AppError(401, "Invalid or missing X-Device-Token.");
    }

    const latitude = Number(payload.latitude);
    const longitude = Number(payload.longitude);
    const sequenceNumber = Number(payload.sequenceNumber ?? 1);
    const accuracyMeters = Number(payload.accuracyMeters ?? 0);
    const altitudeMeters = Number(payload.altitudeMeters ?? 0);
    const speedMps = Number(payload.speedMps ?? 0);
    const provider = (payload.provider || "unknown").trim();
    const batteryPercent = Number(payload.batteryPercent ?? -1);
    const incomingIso = payload.timestampUtc || new Date().toISOString();
    const incomingTsMs = new Date(incomingIso).getTime();
    if (!Number.isFinite(incomingTsMs)) {
      throw new AppError(400, "Invalid timestampUtc.");
    }
    const normalizedTsUtc = new Date(incomingTsMs).toISOString();
    const receivedAtUtc = new Date().toISOString();

    const prevState = locationRepository.getDeviceState(child.id);
    const prevTsMs = prevState?.last_timestamp_utc
      ? new Date(prevState.last_timestamp_utc).getTime()
      : null;

    // S4: Discard older / out-of-order location updates
    if (
      prevState &&
      isStaleUpdate(
        incomingTsMs,
        sequenceNumber,
        prevTsMs,
        prevState.last_sequence_number
      )
    ) {
      const prevNearEdge =
        prevState.last_zone_status === "NEAR_EDGE" ||
        prevState.last_zone_status === "OUTSIDE";
      return {
        accepted: false,
        reason: "STALE_OR_DUPLICATE",
        zoneStatus: prevState.last_zone_status,
        nearEdge: prevNearEdge,
        samplingIntervalSec: computeRecommendedIntervalSec(
          prevNearEdge,
          prevState.last_battery_percent,
          child.manual_interval_sec
        ),
        manualIntervalSec: child.manual_interval_sec ?? null,
      };
    }

    const geofences = geofencesService.listModelsForChild(child.id);
    let zoneStatus: ZoneStatus = "NO_GEOFENCE";
    let nearEdge = false;
    let distanceToEdgeMeters: number | null = null;
    let consecutiveOutsideCount = prevState?.consecutive_outside_count ?? 0;
    let lastValidFixUtc = prevState?.last_valid_fix_utc ?? null;
    let nearestGeofenceName = "Safe Zone";

    // SR2: Reject low-accuracy readings from marking the child as safely inside
    if (accuracyMeters > LOCATION_POLICY.MAX_ACCEPTABLE_ACCURACY_METERS) {
      zoneStatus = "LOW_ACCURACY";
      nearEdge =
        prevState?.last_zone_status === "NEAR_EDGE" ||
        prevState?.last_zone_status === "OUTSIDE";
    } else {
      lastValidFixUtc = receivedAtUtc;
      const evalResult = evaluateChildGeofences(
        latitude,
        longitude,
        geofences,
        new Date(incomingTsMs)
      );

      if (!evalResult.hasActiveGeofences) {
        zoneStatus = "NO_GEOFENCE";
        nearEdge = false;
        consecutiveOutsideCount = 0;
      } else {
        distanceToEdgeMeters = evalResult.minDistanceToEdgeMeters;
        nearestGeofenceName = evalResult.nearestGeofenceName || "Safe Zone";

        if (evalResult.isInsideAny) {
          consecutiveOutsideCount = 0;
          if (
            distanceToEdgeMeters !== null &&
            distanceToEdgeMeters <= LOCATION_POLICY.NEAR_EDGE_METERS
          ) {
            zoneStatus = "NEAR_EDGE";
            nearEdge = true;
          } else {
            zoneStatus = "SAFE";
            nearEdge = false;
          }
        } else {
          // Q6: 1st out-of-area reading switches phone to 2s high-frequency mode;
          // 2nd consecutive out-of-area reading confirms violation & emits alert.
          consecutiveOutsideCount += 1;
          nearEdge = true;
          if (consecutiveOutsideCount >= 2) {
            zoneStatus = "OUTSIDE";
          } else {
            zoneStatus = "NEAR_EDGE";
          }
        }
      }
    }

    const recommendedIntervalSec = computeRecommendedIntervalSec(
      nearEdge,
      batteryPercent,
      child.manual_interval_sec
    );

    locationRepository.insertPoint({
      id: generateId(),
      childId: child.id,
      deviceId: child.device_id,
      sequenceNumber,
      latitude,
      longitude,
      accuracyMeters,
      altitudeMeters,
      speedMps,
      provider,
      batteryPercent,
      samplingIntervalSec:
        Number(payload.samplingIntervalSec) || recommendedIntervalSec,
      zoneStatus,
      distanceToEdgeMeters,
      timestampUtc: normalizedTsUtc,
      receivedAtUtc,
    });

    locationRepository.upsertDeviceState({
      childId: child.id,
      deviceId: child.device_id,
      lastSequenceNumber: sequenceNumber,
      lastTimestampUtc: normalizedTsUtc,
      lastReceivedUtc: receivedAtUtc,
      lastValidFixUtc,
      consecutiveOutsideCount,
      lastZoneStatus: zoneStatus,
      lastBatteryPercent: batteryPercent,
    });

    // Emit confirmed outside-area alert (Q6 + cooldown to avoid spam)
    if (
      zoneStatus === "OUTSIDE" &&
      isCooldownElapsed(
        prevState?.last_outside_alert_utc ?? null,
        LOCATION_POLICY.ALERT_COOLDOWN_MS
      )
    ) {
      locationRepository.updateAlertTimestamp(
        child.id,
        "last_outside_alert_utc",
        receivedAtUtc
      );
      eventBus.emitChildOutsideArea({
        parentId: child.parent_id,
        childId: child.id,
        childName: child.name,
        deviceId: child.device_id,
        latitude,
        longitude,
        distanceToEdgeMeters: distanceToEdgeMeters ?? 0,
        nearestGeofenceName,
        timestampUtc: normalizedTsUtc,
      });
    }

    // SR1: Battery safety alerts (<10% critical power-save, <20% low battery)
    if (
      batteryPercent >= 0 &&
      batteryPercent < LOCATION_POLICY.CRITICAL_BATTERY_THRESHOLD &&
      isCooldownElapsed(
        prevState?.last_critical_battery_alert_utc ?? null,
        LOCATION_POLICY.BATTERY_COOLDOWN_MS
      )
    ) {
      locationRepository.updateAlertTimestamp(
        child.id,
        "last_critical_battery_alert_utc",
        receivedAtUtc
      );
      eventBus.emitDeviceStatusAlert({
        parentId: child.parent_id,
        childId: child.id,
        childName: child.name,
        deviceId: child.device_id,
        alertType: "CRITICAL_BATTERY",
        severity: "CRITICAL",
        title: `${child.name}: Critical Battery (${batteryPercent}%)`,
        message: `Battery dropped to ${batteryPercent}% (<10%). Device switched to 30s power-saving mode (unless near edge).`,
        metadata: { batteryPercent, latitude, longitude },
        timestampUtc: receivedAtUtc,
      });
    } else if (
      batteryPercent >= LOCATION_POLICY.CRITICAL_BATTERY_THRESHOLD &&
      batteryPercent < LOCATION_POLICY.LOW_BATTERY_THRESHOLD &&
      isCooldownElapsed(
        prevState?.last_low_battery_alert_utc ?? null,
        LOCATION_POLICY.BATTERY_COOLDOWN_MS
      )
    ) {
      locationRepository.updateAlertTimestamp(
        child.id,
        "last_low_battery_alert_utc",
        receivedAtUtc
      );
      eventBus.emitDeviceStatusAlert({
        parentId: child.parent_id,
        childId: child.id,
        childName: child.name,
        deviceId: child.device_id,
        alertType: "LOW_BATTERY",
        severity: "WARNING",
        title: `${child.name}: Low Battery (${batteryPercent}%)`,
        message: `Device battery is at ${batteryPercent}% (<20%). Please remind the child to charge.`,
        metadata: { batteryPercent },
        timestampUtc: receivedAtUtc,
      });
    }

    const liveEvent = {
      parentId: child.parent_id,
      childId: child.id,
      childName: child.name,
      deviceId: child.device_id,
      latitude,
      longitude,
      accuracyMeters,
      batteryPercent,
      samplingIntervalSec: recommendedIntervalSec,
      zoneStatus,
      nearEdge,
      distanceToEdgeMeters,
      timestampUtc: normalizedTsUtc,
    };

    eventBus.emitGpsReceived(liveEvent);
    sseHub.sendToParent(child.parent_id, "location_update", {
      ...liveEvent,
      receivedAtUtc,
      isLocationUnknown: accuracyMeters > LOCATION_POLICY.MAX_ACCEPTABLE_ACCURACY_METERS,
    });

    return {
      accepted: true,
      zoneStatus,
      nearEdge,
      distanceToEdgeMeters,
      samplingIntervalSec: recommendedIntervalSec,
      manualIntervalSec: child.manual_interval_sec ?? null,
    };
  },

  getLatestForChild(parentId: string, childId: string) {
    childrenService.getOwnedChild(parentId, childId);
    const latest = locationRepository.getLatestPoint(childId);
    const state = locationRepository.getDeviceState(childId);

    const nowMs = Date.now();
    const lastFixMs = state?.last_valid_fix_utc
      ? new Date(state.last_valid_fix_utc).getTime()
      : null;
    const secondsSinceValidFix =
      lastFixMs !== null ? Math.floor((nowMs - lastFixMs) / 1000) : null;
    const isLocationUnknown =
      secondsSinceValidFix === null ||
      secondsSinceValidFix > LOCATION_POLICY.NO_FIX_ALERT_SEC;

    return {
      latest,
      deviceState: state
        ? {
            lastZoneStatus: state.last_zone_status,
            lastBatteryPercent: state.last_battery_percent,
            lastReceivedUtc: state.last_received_utc,
            lastValidFixUtc: state.last_valid_fix_utc,
            secondsSinceValidFix,
            isLocationUnknown,
          }
        : null,
    };
  },

  getHistoryForChild(parentId: string, childId: string, limit = 100) {
    childrenService.getOwnedChild(parentId, childId);
    const safeLimit = Math.max(1, Math.min(500, limit));
    return locationRepository.getHistory(childId, safeLimit);
  },
};

/**
 * Background Device Status Monitor (SR2 no-fix >60s & O2 offline >10min).
 */
export function startDeviceStatusMonitor(): NodeJS.Timeout {
  return setInterval(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const devices = locationRepository.listAllMonitoredDevices();

    for (const dev of devices) {
      if (!dev.last_received_utc) continue;

      const lastRecvMs = new Date(dev.last_received_utc).getTime();
      const offlineSec = (nowMs - lastRecvMs) / 1000;

      if (
        offlineSec > LOCATION_POLICY.OFFLINE_ALERT_SEC &&
        isCooldownElapsed(
          dev.last_offline_alert_utc,
          LOCATION_POLICY.BATTERY_COOLDOWN_MS,
          nowMs
        )
      ) {
        locationRepository.updateAlertTimestamp(
          dev.child_id,
          "last_offline_alert_utc",
          nowIso
        );
        eventBus.emitDeviceStatusAlert({
          parentId: dev.parent_id,
          childId: dev.child_id,
          childName: dev.child_name,
          deviceId: dev.device_id,
          alertType: "DEVICE_OFFLINE",
          severity: "CRITICAL",
          title: `${dev.child_name}: Device Offline`,
          message: `No telemetry received from ${dev.device_id} for over 10 minutes (O2).`,
          metadata: { lastReceivedUtc: dev.last_received_utc },
          timestampUtc: nowIso,
        });
        continue;
      }

      if (dev.last_valid_fix_utc) {
        const lastFixMs = new Date(dev.last_valid_fix_utc).getTime();
        const noFixSec = (nowMs - lastFixMs) / 1000;
        if (
          noFixSec > LOCATION_POLICY.NO_FIX_ALERT_SEC &&
          offlineSec <= LOCATION_POLICY.OFFLINE_ALERT_SEC &&
          isCooldownElapsed(
            dev.last_no_fix_alert_utc,
            LOCATION_POLICY.BATTERY_COOLDOWN_MS,
            nowMs
          )
        ) {
          locationRepository.updateAlertTimestamp(
            dev.child_id,
            "last_no_fix_alert_utc",
            nowIso
          );
          eventBus.emitDeviceStatusAlert({
            parentId: dev.parent_id,
            childId: dev.child_id,
            childName: dev.child_name,
            deviceId: dev.device_id,
            alertType: "NO_GPS_FIX",
            severity: "WARNING",
            title: `${dev.child_name}: Location Unknown (>60s)`,
            message: `No valid GPS fix for over 60 seconds. Showing last known location with timestamp (SR2).`,
            metadata: { lastValidFixUtc: dev.last_valid_fix_utc },
            timestampUtc: nowIso,
          });
        }
      }
    }
  }, 15_000);
}
