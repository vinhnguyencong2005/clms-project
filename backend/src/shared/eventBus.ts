import { EventEmitter } from "events";

export interface GpsLocationReceivedEvent {
  parentId: string;
  childId: string;
  childName: string;
  deviceId: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  batteryPercent: number;
  samplingIntervalSec: number;
  zoneStatus: string;
  nearEdge: boolean;
  distanceToEdgeMeters: number | null;
  timestampUtc: string;
}

export interface ChildOutsideAreaEvent {
  parentId: string;
  childId: string;
  childName: string;
  deviceId: string;
  latitude: number;
  longitude: number;
  distanceToEdgeMeters: number;
  nearestGeofenceName: string;
  timestampUtc: string;
}

export interface DeviceStatusAlertEvent {
  parentId: string;
  childId: string;
  childName: string;
  deviceId: string;
  alertType: "LOW_BATTERY" | "CRITICAL_BATTERY" | "NO_GPS_FIX" | "DEVICE_OFFLINE";
  severity: "WARNING" | "CRITICAL";
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  timestampUtc: string;
}

export interface GeofenceChangedEvent {
  parentId: string;
  childId: string;
  childName: string;
  geofenceId: string;
  geofenceName: string;
  action: "CREATED" | "UPDATED" | "DELETED";
  timestampUtc: string;
}

export const CLMS_EVENTS = {
  GPS_LOCATION_RECEIVED: "gps.location.received",
  CHILD_OUTSIDE_AREA: "child.outside.area",
  DEVICE_STATUS_ALERT: "device.status.alert",
  GEOFENCE_CHANGED: "geofence.changed",
} as const;

class ClmsEventBus extends EventEmitter {
  emitGpsReceived(payload: GpsLocationReceivedEvent): void {
    this.emit(CLMS_EVENTS.GPS_LOCATION_RECEIVED, payload);
  }

  emitChildOutsideArea(payload: ChildOutsideAreaEvent): void {
    this.emit(CLMS_EVENTS.CHILD_OUTSIDE_AREA, payload);
  }

  emitDeviceStatusAlert(payload: DeviceStatusAlertEvent): void {
    this.emit(CLMS_EVENTS.DEVICE_STATUS_ALERT, payload);
  }

  emitGeofenceChanged(payload: GeofenceChangedEvent): void {
    this.emit(CLMS_EVENTS.GEOFENCE_CHANGED, payload);
  }
}

export const eventBus = new ClmsEventBus();
