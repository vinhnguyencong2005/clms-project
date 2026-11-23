const mqtt = require('mqtt');
const mqttConfig = require('../config/mqtt');
const { Children } = require('./dbStore');
const { processGeofences } = require('./geofenceEngine');
const { broadcastTelemetry, broadcastDeviceStatus } = require('./socketService');

let client = null;

/**
 * Initializes and starts the MQTT Subscriber Client.
 */
function startMQTTService() {
  console.log(`[MQTT] Connecting to broker at ${mqttConfig.brokerUrl}...`);

  client = mqtt.connect(mqttConfig.brokerUrl, mqttConfig.options);

  client.on('connect', () => {
    console.log('[MQTT] Connected to MQTT broker successfully.');

    // Subscribe to Telemetry and Device Status topics
    client.subscribe([mqttConfig.topics.telemetry, mqttConfig.topics.status], (err) => {
      if (err) {
        console.error('[MQTT] Subscription error:', err);
      } else {
        console.log(`[MQTT] Subscribed to:\n  - ${mqttConfig.topics.telemetry}\n  - ${mqttConfig.topics.status}`);
      }
    });
  });

  client.on('message', async (topic, message) => {
    try {
      const payloadStr = message.toString();
      const payload = JSON.parse(payloadStr);

      // Parse topic segments: clms / devices / {deviceId} / {type}
      const parts = topic.split('/');
      if (parts.length < 4 || parts[0] !== 'clms' || parts[1] !== 'devices') {
        return;
      }

      const deviceId = parts[2];
      const messageType = parts[3]; // 'telemetry' or 'status'

      if (messageType === 'telemetry') {
        await handleTelemetryMessage(deviceId, payload);
      } else if (messageType === 'status') {
        await handleStatusMessage(deviceId, payload);
      }
    } catch (err) {
      console.error(`[MQTT] Error processing message on ${topic}:`, err.message);
    }
  });

  client.on('error', (err) => {
    console.error('[MQTT] Connection error:', err.message);
  });

  client.on('reconnect', () => {
    console.log('[MQTT] Attempting to reconnect to broker...');
  });

  return client;
}

/**
 * Handles incoming GPS telemetry.
 */
async function handleTelemetryMessage(deviceId, payload) {
  const { lat, lng, accuracy, battery, timestamp } = payload;

  if (typeof lat !== 'number' || typeof lng !== 'number') {
    console.warn(`[MQTT] Invalid coordinates received from device ${deviceId}:`, payload);
    return;
  }

  // Find linked child in database
  let child = await Children.findOne({ deviceId });

  if (!child) {
    console.warn(`[MQTT] Unregistered device ${deviceId} transmitted telemetry. Creating auto-registered device.`);
    child = await Children.create({
      deviceId,
      childName: `Device ${deviceId}`,
      parentId: 'usr_demo_parent_001', // Link to demo parent or orphan
      lastLocation: { lat, lng, accuracy: accuracy || 5, timestamp: timestamp || Math.floor(Date.now() / 1000) },
      battery: battery !== undefined ? battery : 100,
      status: 'SAFE'
    });
  } else {
    // Update child database record with latest telemetry
    child = await Children.findByIdAndUpdate(child._id || child.id, {
      lastLocation: {
        lat,
        lng,
        accuracy: accuracy !== undefined ? accuracy : (child.lastLocation?.accuracy || 5),
        timestamp: timestamp || Math.floor(Date.now() / 1000)
      },
      battery: battery !== undefined ? battery : child.battery,
      lastSeen: new Date()
    });
  }

  // Evaluate Geofences and detect violations / low battery
  await processGeofences(child, {
    lat,
    lng,
    accuracy: accuracy || 5,
    battery: battery !== undefined ? battery : child.battery,
    timestamp: timestamp || Math.floor(Date.now() / 1000)
  });

  // Broadcast live telemetry via WebSockets to connected React parents
  broadcastTelemetry(child, {
    lat,
    lng,
    accuracy: accuracy || 5,
    battery: battery !== undefined ? battery : child.battery,
    timestamp: timestamp || Math.floor(Date.now() / 1000)
  });
}

/**
 * Handles incoming Device Status / Battery warnings.
 */
async function handleStatusMessage(deviceId, payload) {
  let child = await Children.findOne({ deviceId });
  if (!child) return;

  const update = { lastSeen: new Date() };
  if (typeof payload.battery === 'number') {
    update.battery = payload.battery;
  }
  if (payload.status) {
    update.status = payload.status;
  }

  child = await Children.findByIdAndUpdate(child._id || child.id, update);
  broadcastDeviceStatus(child, payload);
}

/**
 * Helper to publish a message from backend or simulator
 */
function publishMessage(topic, payload) {
  if (client && client.connected) {
    client.publish(topic, JSON.stringify(payload));
    return true;
  }
  return false;
}

module.exports = {
  startMQTTService,
  publishMessage,
  getClient: () => client
};
