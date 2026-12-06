import { dbAll, dbGet, dbRun } from "../../shared/database";
import { NotificationSeverity } from "./notifications.domain";

export interface NotificationRow {
  id: string;
  parent_id: string;
  child_id: string | null;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  metadata_json: string;
  delivered_via: string;
  acknowledged: number;
  created_at_utc: string;
}

export const notificationsRepository = {
  insert(input: {
    id: string;
    parentId: string;
    childId: string | null;
    type: string;
    severity: NotificationSeverity;
    title: string;
    message: string;
    metadataJson: string;
    deliveredVia: string;
    createdAtUtc: string;
  }): void {
    dbRun(
      `INSERT INTO notifications (
        id, parent_id, child_id, type, severity, title, message,
        metadata_json, delivered_via, acknowledged, created_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        input.id,
        input.parentId,
        input.childId,
        input.type,
        input.severity,
        input.title,
        input.message,
        input.metadataJson,
        input.deliveredVia,
        input.createdAtUtc,
      ]
    );
  },

  listByParent(parentId: string, limit = 50): NotificationRow[] {
    return dbAll<NotificationRow>(
      "SELECT * FROM notifications WHERE parent_id = ? ORDER BY created_at_utc DESC LIMIT ?",
      [parentId, limit]
    );
  },

  findByIdAndParent(id: string, parentId: string): NotificationRow | null {
    return dbGet<NotificationRow>(
      "SELECT * FROM notifications WHERE id = ? AND parent_id = ?",
      [id, parentId]
    );
  },

  acknowledge(id: string, parentId: string): void {
    dbRun(
      "UPDATE notifications SET acknowledged = 1 WHERE id = ? AND parent_id = ?",
      [id, parentId]
    );
  },

  acknowledgeAll(parentId: string): void {
    dbRun("UPDATE notifications SET acknowledged = 1 WHERE parent_id = ?", [
      parentId,
    ]);
  },

  updateDeliveredVia(id: string, deliveredVia: string): void {
    dbRun("UPDATE notifications SET delivered_via = ? WHERE id = ?", [
      deliveredVia,
      id,
    ]);
  },
};
