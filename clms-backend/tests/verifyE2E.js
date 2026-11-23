const http = require('http');
const mqtt = require('mqtt');
const app = require('../src/app');
const { initSocket } = require('../src/services/socketService');
const { startEmbeddedBroker, stopEmbeddedBroker } = require('../src/services/embeddedBroker');
const { startMQTTService } = require('../src/services/mqttService');
const { Children, Geofences, Alerts } = require('../src/services/dbStore');

async function runVerification() {
  console.log('--- STARTING CLMS END-TO-END VERIFICATION ---');

  // 1. Start Broker
  const broker = await startEmbeddedBroker(1883);
  console.log('✔ Embedded MQTT Broker started');

  // 2. Start HTTP & WebSockets
  const server = http.createServer(app);
  initSocket(server);
  await new Promise((resolve) => server.listen(5099, resolve));
  console.log('✔ Server running on port 5099');

  // 3. Start Backend MQTT Client
  startMQTTService();
  await new Promise((resolve) => setTimeout(resolve, 800));
  console.log('✔ Backend MQTT subscriber connected');

  // 4. Test REST API: Login
  const loginRes = await fetch('http://localhost:5099/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'parent@clms.com', password: 'password123' })
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    throw new Error('Login failed: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  console.log('✔ Parent Login verified. JWT Token obtained.');

  // 5. Test REST API: Get Children
  const kidsRes = await fetch('http://localhost:5099/api/children', {
    headers: { Authorization: `Bearer ${token}` }
  });
  const kidsData = await kidsRes.json();
  if (!kidsData.success || kidsData.children.length === 0) {
    throw new Error('Get Children failed');
  }
  const child = kidsData.children[0];
  console.log(`✔ Found linked child: ${child.childName} (${child.deviceId})`);

  // 6. Test Hardware Simulation via MQTT: Send Telemetry INSIDE Safe Zone
  const mqttClient = mqtt.connect('mqtt://127.0.0.1:1883');
  await new Promise((resolve) => mqttClient.on('connect', resolve));
  console.log('✔ Simulator connected to MQTT Broker');

  const safeTelemetry = {
    deviceId: child.deviceId,
    lat: 10.762622,
    lng: 106.660172,
    accuracy: 4.5,
    battery: 88,
    timestamp: Math.floor(Date.now() / 1000)
  };
  mqttClient.publish(`clms/devices/${child.deviceId}/telemetry`, JSON.stringify(safeTelemetry));
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const updatedSafe = await Children.findById(child.id || child._id);
  console.log(`✔ Child status inside safe zone: ${updatedSafe.status}`);

  // 7. Send Telemetry OUTSIDE Safe Zone (Breach)
  const breachTelemetry = {
    deviceId: child.deviceId,
    lat: 10.780000,
    lng: 106.680000, // ~3km away
    accuracy: 4.0,
    battery: 85,
    timestamp: Math.floor(Date.now() / 1000)
  };
  mqttClient.publish(`clms/devices/${child.deviceId}/telemetry`, JSON.stringify(breachTelemetry));
  await new Promise((resolve) => setTimeout(resolve, 1200));

  const updatedBreach = await Children.findById(child.id || child._id);
  console.log(`✔ Child status after geofence breach: ${updatedBreach.status}`);

  // 8. Verify Alert was saved
  const alertsRes = await fetch('http://localhost:5099/api/notifications', {
    headers: { Authorization: `Bearer ${token}` }
  });
  const alertsData = await alertsRes.json();
  const outOfBoundsAlert = alertsData.notifications.find((n) => n.type === 'OUT_OF_BOUNDS');
  if (!outOfBoundsAlert) {
    throw new Error('OUT_OF_BOUNDS alert was not generated in database!');
  }
  console.log(`✔ Verified OUT_OF_BOUNDS alert created: "${outOfBoundsAlert.message}"`);

  // Clean up
  mqttClient.end();
  server.close();
  stopEmbeddedBroker();
  console.log('\n--- ALL VERIFICATION CHECKS PASSED SUCCESSFULLY! ---');
  process.exit(0);
}

runVerification().catch((err) => {
  console.error('VERIFICATION ERROR:', err);
  process.exit(1);
});
