import { decryptCoord, encryptCoord } from "../../shared/crypto";
import { dbAll, dbGet, dbRun } from "../../shared/database";
import { ZoneStatus } from "./location.domain";

export interface LocationPointRow {
  id: string;
  child_id: string;
  device_id: string;
  sequence_number: number;
  lat_enc: string;
  lng_enc: string;
  accuracy_meters: number;
  altitude_meters: number;
  speed_mps: number;
  provider: string;
  battery_percent: number;
  sampling_interval_sec: number;
  zone_status: ZoneStatus;
  distance_to_edge_m: number | null;
  timestamp_utc: string;
  received_at_utc: string;
}

export interface DecodedLocationPoint {
  id: string;
  childId: string;
  deviceId: string;
  sequenceNumber: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  altitudeMeters: number;
  speedMps: number;
  provider: string;
  batteryPercent: number;
  samplingIntervalSec: number;
  zoneStatus: ZoneStatus;
  distanceToEdgeMeters: number | null;
  timestampUtc: string;
  receivedAtUtc: string;
}

export interface DeviceStateRow {
  child_id: string;
  device_id: string;
  last_sequence_number: number;
  last_timestamp_utc: string | null;
  last_received_utc: string | null;
  last_valid_fix_utc: string | null;
  consecutive_outside_count: number;
  last_zone_status: ZoneStatus;
  last_battery_percent: number;
  last_outside_alert_utc: string | null;
  last_low_battery_alert_utc: string | null;
  last_critical_battery_alert_utc: string | null;
  last_no_fix_alert_utc: string | null;
  last_offline_alert_utc: string | null;
}

export interface MonitoredDeviceRow extends DeviceStateRow {
  parent_id: string;
  child_name: string;
}

function decodeRow(row: LocationPointRow): DecodedLocationPoint {
  return {
    id: row.id,
    childId: row.child_id,
    deviceId: row.device_id,
    sequenceNumber: row.sequence_number,
    latitude: decryptCoord(row.lat_enc),
    longitude: decryptCoord(row.lng_enc),
    accuracyMeters: row.accuracy_meters,
    altitudeMeters: row.altitude_meters,
    speedMps: row.speed_mps,
    provider: row.provider,
    batteryPercent: row.battery_percent,
    samplingIntervalSec: row.sampling_interval_sec,
    zoneStatus: row.zone_status,
    distanceToEdgeMeters: row.distance_to_edge_m,
    timestampUtc: row.timestamp_utc,
    receivedAtUtc: row.received_at_utc,
  };
}

export const locationRepository = {
  insertPoint(input: {
    id: string;
    childId: string;
    deviceId: string;
    sequenceNumber: number;
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    altitudeMeters: number;
    speedMps: number;
    provider: string;
    batteryPercent: number;
    samplingIntervalSec: number;
    zoneStatus: ZoneStatus;
    distanceToEdgeMeters: number | null;
    timestampUtc: string;
    receivedAtUtc: string;
  }): void {
    dbRun(
      `INSERT INTO location_points (
        id, child_id, device_id, sequence_number, lat_enc, lng_enc,
        accuracy_meters, altitude_meters, speed_mps, provider, battery_percent,
        sampling_interval_sec, zone_status, distance_to_edge_m, timestamp_utc, received_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.id,
        input.childId,
        input.deviceId,
        input.sequenceNumber,
        encryptCoord(input.latitude),
        encryptCoord(input.longitude),
        input.accuracyMeters,
        input.altitudeMeters,
        input.speedMps,
        input.provider,
        input.batteryPercent,
        input.samplingIntervalSec,
        input.zoneStatus,
        input.distanceToEdgeMeters,
        input.timestampUtc,
        input.receivedAtUtc,
      ]
    );
  },

  getLatestPoint(childId: string): DecodedLocationPoint | null {
    const row = dbGet<LocationPointRow>(
      "SELECT * FROM location_points WHERE child_id = ? ORDER BY received_at_utc DESC LIMIT 1",
      [childId]
    );
    return row ? decodeRow(row) : null;
  },

  getHistory(childId: string, limit = 100): DecodedLocationPoint[] {
    const rows = dbAll<LocationPointRow>(
      "SELECT * FROM location_points WHERE child_id = ? ORDER BY received_at_utc DESC LIMIT ?",
      [childId, limit]
    );
    return rows.map(decodeRow).reverse();
  },

  getDeviceState(childId: string): DeviceStateRow | null {
    return dbGet<DeviceStateRow>(
      "SELECT * FROM device_state WHERE child_id = ?",
      [childId]
    );
  },

  upsertDeviceState(state: {
    childId: string;
    deviceId: string;
    lastSequenceNumber: number;
    lastTimestampUtc: string | null;
    lastReceivedUtc: string;
    lastValidFixUtc: string | null;
    consecutiveOutsideCount: number;
    lastZoneStatus: ZoneStatus;
    lastBatteryPercent: number;
  }): void {
    dbRun(
      `INSERT INTO device_state (
        child_id, device_id, last_sequence_number, last_timestamp_utc, last_received_utc,
        last_valid_fix_utc, consecutive_outside_count, last_zone_status, last_battery_percent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(child_id) DO UPDATE SET
        device_id = excluded.device_id,
        last_sequence_number = excluded.last_sequence_number,
        last_timestamp_utc = excluded.last_timestamp_utc,
        last_received_utc = excluded.last_received_utc,
        last_valid_fix_utc = excluded.last_valid_fix_utc,
        consecutive_outside_count = excluded.consecutive_outside_count,
        last_zone_status = excluded.last_zone_status,
        last_battery_percent = excluded.last_battery_percent`,
      [
        state.childId,
        state.deviceId,
        state.lastSequenceNumber,
        state.lastTimestampUtc,
        state.lastReceivedUtc,
        state.lastValidFixUtc,
        state.consecutiveOutsideCount,
        state.lastZoneStatus,
        state.lastBatteryPercent,
      ]
    );
  },

  updateAlertTimestamp(
    childId: string,
    column:
      | "last_outside_alert_utc"
      | "last_low_battery_alert_utc"
      | "last_critical_battery_alert_utc"
      | "last_no_fix_alert_utc"
      | "last_offline_alert_utc",
    timestampUtc: string
  ): void {
    dbRun(`UPDATE device_state SET ${column} = ? WHERE child_id = ?`, [
      timestampUtc,
      childId,
    ]);
  },

  listAllMonitoredDevices(): MonitoredDeviceRow[] {
    return dbAll<MonitoredDeviceRow>(
      `SELECT ds.*, c.parent_id, c.name AS child_name
       FROM device_state ds
       JOIN children c ON c.id = ds.child_id`
    );
  },
};
