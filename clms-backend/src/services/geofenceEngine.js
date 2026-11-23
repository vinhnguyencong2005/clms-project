const { isPointInCircle } = require('../utils/haversine');
const { isPointInPolygon } = require('../utils/rayCasting');
const { Geofences, Alerts, Children } = require('./dbStore');
const { broadcastAlert } = require('./socketService');

// In-memory debounce state to prevent alert flooding on successive telemetry ticks
const lastAlertTime = {}; // key: `${childId}_${alertType}` -> timestamp

const ALERT_THROTTLE_MS = 60 * 1000; // Throttle duplicate alerts of same type to 1 per minute

/**
 * Checks if a coordinate point is inside a single geofence definition.
 * 
 * @param {{ lat: number, lng: number }} point 
 * @param {object} geofence 
 * @returns {boolean}
 */
function isPointInGeofence(point, geofence) {
  if (!geofence.isActive) return false;

  if (geofence.type === 'CIRCULAR') {
    if (!geofence.center || typeof geofence.center.lat !== 'number' || typeof geofence.center.lng !== 'number') {
      return false;
    }
    return isPointInCircle(point, geofence.center, geofence.radiusMeters || 100);
  }

  if (geofence.type === 'FOUR_POINT') {
    if (!Array.isArray(geofence.polygonPoints) || geofence.polygonPoints.length < 3) {
      return false;
    }
    return isPointInPolygon(point, geofence.polygonPoints);
  }

  return false;
}

/**
 * Evaluates the incoming telemetry location against all active geofences for this child.
 * 
 * @param {object} child The child database record
 * @param {{ lat: number, lng: number, accuracy?: number, battery?: number, timestamp?: number }} telemetry 
 * @returns {Promise<{ isInsideSafeZone: boolean, triggeredAlerts: Array<object> }>}
 */
async function processGeofences(child, telemetry) {
  const childId = child._id || child.id;
  const parentId = child.parentId;
  const point = { lat: telemetry.lat, lng: telemetry.lng };

  // 1. Fetch all active geofences configured for this child
  const activeGeofences = await Geofences.find({ childId: childId, isActive: true });

  let isInsideAnySafeZone = false;
  let matchingGeofences = [];

  if (activeGeofences.length === 0) {
    // If no geofences configured, child is considered safe by default
    isInsideAnySafeZone = true;
  } else {
    for (const fence of activeGeofences) {
      if (isPointInGeofence(point, fence)) {
        isInsideAnySafeZone = true;
        matchingGeofences.push(fence);
      }
    }
  }

  const triggeredAlerts = [];
  const now = Date.now();
  const previousStatus = child.status;

  // 2. Geofence Boundary Check & Alert
  if (!isInsideAnySafeZone && activeGeofences.length > 0) {
    const alertKey = `${childId}_OUT_OF_BOUNDS`;
    const lastTrigger = lastAlertTime[alertKey] || 0;

    // Trigger alert if transitioning from SAFE -> OUT_OF_BOUNDS or throttle period elapsed
    if (previousStatus !== 'OUT_OF_BOUNDS' || (now - lastTrigger) > ALERT_THROTTLE_MS) {
      lastAlertTime[alertKey] = now;

      const alertRecord = await Alerts.create({
        childId: childId,
        parentId: parentId,
        type: 'OUT_OF_BOUNDS',
        message: `⚠️ Alert: ${child.childName} has left all defined safe zones! Current coordinates: (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`,
        location: point,
        battery: telemetry.battery,
        timestamp: Math.floor(now / 1000)
      });

      triggeredAlerts.push(alertRecord);

      // Broadcast alert over WebSockets
      broadcastAlert(parentId, {
        ...alertRecord,
        childName: child.childName,
        deviceId: child.deviceId
      });

      console.warn(`[GEOFENCE ALERT] Child ${child.childName} (${child.deviceId}) is OUT OF BOUNDS!`);
    }

    // Update child status to OUT_OF_BOUNDS
    await Children.findByIdAndUpdate(childId, {
      status: 'OUT_OF_BOUNDS',
      lastSeen: new Date()
    });
  } else {
    // Child is inside safe zone
    if (previousStatus === 'OUT_OF_BOUNDS') {
      console.log(`[GEOFENCE INFO] Child ${child.childName} has returned inside a safe zone.`);
    }

    // If battery is not critical, restore status to SAFE
    if (telemetry.battery === undefined || telemetry.battery >= 20) {
      await Children.findByIdAndUpdate(childId, {
        status: 'SAFE',
        lastSeen: new Date()
      });
    }
  }

  // 3. Low Battery Check (< 20%)
  if (typeof telemetry.battery === 'number' && telemetry.battery < 20) {
    const batteryKey = `${childId}_LOW_BATTERY`;
    const lastBatteryTrigger = lastAlertTime[batteryKey] || 0;

    if ((now - lastBatteryTrigger) > ALERT_THROTTLE_MS) {
      lastAlertTime[batteryKey] = now;

      const batteryAlert = await Alerts.create({
        childId: childId,
        parentId: parentId,
        type: 'LOW_BATTERY',
        message: `🔋 Warning: Low battery on ${child.childName}'s tracker (${telemetry.battery}% remaining). Please charge soon.`,
        location: point,
        battery: telemetry.battery,
        timestamp: Math.floor(now / 1000)
      });

      triggeredAlerts.push(batteryAlert);

      broadcastAlert(parentId, {
        ...batteryAlert,
        childName: child.childName,
        deviceId: child.deviceId
      });

      console.warn(`[BATTERY ALERT] Child ${child.childName} tracker has LOW BATTERY: ${telemetry.battery}%`);
    }
  }

  return {
    isInsideSafeZone: isInsideAnySafeZone,
    matchingGeofences,
    triggeredAlerts
  };
}

module.exports = {
  isPointInGeofence,
  processGeofences
};
