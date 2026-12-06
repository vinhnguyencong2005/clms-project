import { NotificationDto } from "./notifications.domain";

/**
 * Backup Notification Service (Question 5 & Question 7):
 * Simulates diverse fallback delivery (SMS / Email) when primary push/SSE delivery
 * fails or is not acknowledged within the 10-second receipt window (S2).
 */
export const notificationBackupService = {
  sendFallbackAlert(notification: NotificationDto): void {
    console.warn(
      `[CLMS BACKUP NOTIFICATION -> SMS/EMAIL] parent=${notification.parentId} severity=${notification.severity} title="${notification.title}" msg="${notification.message}"`
    );
  },
};
