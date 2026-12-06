import { generateId } from "../../shared/crypto";
import { AppError } from "../../shared/errors";
import {
  ChildOutsideAreaEvent,
  CLMS_EVENTS,
  DeviceStatusAlertEvent,
  eventBus,
  GeofenceChangedEvent,
} from "../../shared/eventBus";
import { sseHub } from "../../shared/sseHub";
import { notificationBackupService } from "./notifications.backup";
import { NotificationDto, NotificationSeverity } from "./notifications.domain";
import {
  NotificationRow,
  notificationsRepository,
} from "./notifications.repository";

function rowToDto(row: NotificationRow): NotificationDto {
  let metadata: Record<string, unknown> = {};
  try {
    metadata = JSON.parse(row.metadata_json) as Record<string, unknown>;
  } catch {
    metadata = {};
  }
  return {
    id: row.id,
    parentId: row.parent_id,
    childId: row.child_id,
    type: row.type,
    severity: row.severity,
    title: row.title,
    message: row.message,
    metadata,
    deliveredVia: row.delivered_via,
    acknowledged: row.acknowledged === 1,
    createdAtUtc: row.created_at_utc,
  };
}

function createAndDispatch(input: {
  parentId: string;
  childId: string | null;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  createdAtUtc: string;
}): NotificationDto {
  const id = generateId();
  const hasClients = sseHub.hasConnectedClients(input.parentId);
  const initialChannel = hasClients ? "SSE" : "STORED_OFFLINE";

  notificationsRepository.insert({
    id,
    parentId: input.parentId,
    childId: input.childId,
    type: input.type,
    severity: input.severity,
    title: input.title,
    message: input.message,
    metadataJson: JSON.stringify(input.metadata),
    deliveredVia: initialChannel,
    createdAtUtc: input.createdAtUtc,
  });

  const dto: NotificationDto = {
    id,
    parentId: input.parentId,
    childId: input.childId,
    type: input.type,
    severity: input.severity,
    title: input.title,
    message: input.message,
    metadata: input.metadata,
    deliveredVia: initialChannel,
    acknowledged: false,
    createdAtUtc: input.createdAtUtc,
  };

  sseHub.sendToParent(input.parentId, "notification", dto);

  // S2: If critical alert is unacknowledged or parent is offline after 10s, trigger Backup SMS/Email
  if (input.severity === "CRITICAL") {
    const timer = setTimeout(() => {
      try {
        const latest = notificationsRepository.findByIdAndParent(
          id,
          input.parentId
        );
        if (latest && latest.acknowledged === 0) {
          const nextChannel = hasClients
            ? "SSE+BACKUP_SMS_EMAIL"
            : "BACKUP_SMS_EMAIL";
          notificationsRepository.updateDeliveredVia(id, nextChannel);
          const updatedDto = { ...dto, deliveredVia: nextChannel };
          notificationBackupService.sendFallbackAlert(updatedDto);
          sseHub.sendToParent(input.parentId, "notification_updated", updatedDto);
        }
      } catch (err) {
        console.error("[CLMS NOTIF] Backup fallback check failed:", err);
      }
    }, 10_000);
    timer.unref();
  }

  return dto;
}

let initialized = false;

export function initNotificationSubscribers(): void {
  if (initialized) return;
  initialized = true;

  eventBus.on(
    CLMS_EVENTS.CHILD_OUTSIDE_AREA,
    (evt: ChildOutsideAreaEvent) => {
      createAndDispatch({
        parentId: evt.parentId,
        childId: evt.childId,
        type: "OUTSIDE_AREA",
        severity: "CRITICAL",
        title: `${evt.childName} left safe zone "${evt.nearestGeofenceName}"`,
        message: `Confirmed outside boundary by ${evt.distanceToEdgeMeters.toFixed(
          0
        )} m at ${evt.latitude.toFixed(5)}, ${evt.longitude.toFixed(5)}.`,
        metadata: {
          deviceId: evt.deviceId,
          latitude: evt.latitude,
          longitude: evt.longitude,
          distanceToEdgeMeters: evt.distanceToEdgeMeters,
        },
        createdAtUtc: evt.timestampUtc,
      });
    }
  );

  eventBus.on(
    CLMS_EVENTS.DEVICE_STATUS_ALERT,
    (evt: DeviceStatusAlertEvent) => {
      createAndDispatch({
        parentId: evt.parentId,
        childId: evt.childId,
        type: evt.alertType,
        severity: evt.severity,
        title: evt.title,
        message: evt.message,
        metadata: evt.metadata,
        createdAtUtc: evt.timestampUtc,
      });
    }
  );

  eventBus.on(
    CLMS_EVENTS.GEOFENCE_CHANGED,
    (evt: GeofenceChangedEvent) => {
      createAndDispatch({
        parentId: evt.parentId,
        childId: evt.childId,
        type: "GEOFENCE_CHANGED",
        severity: "INFO",
        title: `Safe zone "${evt.geofenceName}" ${evt.action.toLowerCase()}`,
        message: `Safe zone configuration for ${evt.childName} was ${evt.action.toLowerCase()} (SEC2 audit notice).`,
        metadata: {
          geofenceId: evt.geofenceId,
          action: evt.action,
        },
        createdAtUtc: evt.timestampUtc,
      });
    }
  );
}

export const notificationsService = {
  listForParent(parentId: string, limit = 50): NotificationDto[] {
    return notificationsRepository
      .listByParent(parentId, Math.max(1, Math.min(200, limit)))
      .map(rowToDto);
  },

  acknowledge(parentId: string, notificationId: string): void {
    const existing = notificationsRepository.findByIdAndParent(
      notificationId,
      parentId
    );
    if (!existing) {
      throw new AppError(404, "Notification not found.");
    }
    notificationsRepository.acknowledge(notificationId, parentId);
  },

  acknowledgeAll(parentId: string): void {
    notificationsRepository.acknowledgeAll(parentId);
  },
};
