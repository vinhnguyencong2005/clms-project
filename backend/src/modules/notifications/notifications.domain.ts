export type NotificationSeverity = "INFO" | "WARNING" | "CRITICAL";

export interface NotificationDto {
  id: string;
  parentId: string;
  childId: string | null;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  deliveredVia: string;
  acknowledged: boolean;
  createdAtUtc: string;
}
