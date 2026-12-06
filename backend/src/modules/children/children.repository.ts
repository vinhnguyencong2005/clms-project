import { dbAll, dbGet, dbRun } from "../../shared/database";

export interface ChildRow {
  id: string;
  parent_id: string;
  name: string;
  device_id: string;
  device_token: string;
  manual_interval_sec: number | null;
  created_at_utc: string;
}

export const childrenRepository = {
  listByParent(parentId: string): ChildRow[] {
    return dbAll<ChildRow>(
      "SELECT * FROM children WHERE parent_id = ? ORDER BY created_at_utc ASC",
      [parentId]
    );
  },

  findById(childId: string): ChildRow | null {
    return dbGet<ChildRow>("SELECT * FROM children WHERE id = ?", [childId]);
  },

  findByIdAndParent(childId: string, parentId: string): ChildRow | null {
    return dbGet<ChildRow>(
      "SELECT * FROM children WHERE id = ? AND parent_id = ?",
      [childId, parentId]
    );
  },

  findByDeviceId(deviceId: string): ChildRow | null {
    return dbGet<ChildRow>("SELECT * FROM children WHERE device_id = ?", [
      deviceId,
    ]);
  },

  create(child: {
    id: string;
    parentId: string;
    name: string;
    deviceId: string;
    deviceToken: string;
    createdAtUtc: string;
  }): void {
    dbRun(
      `INSERT INTO children (id, parent_id, name, device_id, device_token, created_at_utc)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        child.id,
        child.parentId,
        child.name,
        child.deviceId,
        child.deviceToken,
        child.createdAtUtc,
      ]
    );
    dbRun(
      `INSERT INTO device_state (child_id, device_id, last_sequence_number, last_zone_status, last_battery_percent)
       VALUES (?, ?, 0, 'UNKNOWN', -1)`,
      [child.id, child.deviceId]
    );
  },

  updateDeviceToken(childId: string, deviceToken: string): void {
    dbRun("UPDATE children SET device_token = ? WHERE id = ?", [
      deviceToken,
      childId,
    ]);
  },

  updateManualInterval(childId: string, intervalSec: number | null): void {
    dbRun("UPDATE children SET manual_interval_sec = ? WHERE id = ?", [
      intervalSec,
      childId,
    ]);
  },

  deleteById(childId: string): void {
    dbRun("DELETE FROM children WHERE id = ?", [childId]);
  },
};
