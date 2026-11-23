/**
 * CLMS GPS Hardware Device Simulator
 * Simulates an Arduino / ESP32 node transmitting GPS telemetry & status over MQTT.
 */

const mqtt = require('mqtt');

const BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://127.0.0.1:1883';
const DEVICE_ID = process.env.DEVICE_ID || 'ARDUINO_CHILD_001';

console.log('========================================================');
console.log('   CLMS Edge Hardware GPS Device Simulator');
console.log(`   Target Device ID: ${DEVICE_ID}`);
console.log(`   Connecting to:    ${BROKER_URL}`);
console.log('========================================================\n');

const client = mqtt.connect(BROKER_URL, {
  clientId: `sim_${DEVICE_ID}_${Math.random().toString(16).slice(2, 6)}`,
  clean: true
});

// Starting center (e.g., Home coordinates in Ho Chi Minh City)
let currentLat = 10.762622;
let currentLng = 106.660172;
let battery = 88;
let accuracy = 4.2;
let isOutOfBoundsMode = false;
let intervalTimer = null;

// Simulated walking path waypoints
const walkPath = [
  { lat: 10.762622, lng: 106.660172, label: 'Home Safe Center' },
  { lat: 10.762810, lng: 106.660350, label: 'Front Yard' },
  { lat: 10.763100, lng: 106.660600, label: 'Neighborhood Sidewalk' },
  { lat: 10.763600, lng: 106.661000, label: 'Near Safe Zone Boundary (~130m)' },
  { lat: 10.764800, lng: 106.662200, label: 'OUT OF BOUNDS - Main Intersection (~310m)' },
  { lat: 10.766500, lng: 106.664000, label: 'OUT OF BOUNDS - City Market (~600m)' },
  { lat: 10.764500, lng: 106.663000, label: 'Heading Back Toward Safe Zone' },
  { lat: 10.762900, lng: 106.660400, label: 'Back Inside Safe Zone' }
];
let pathIndex = 0;

function publishTelemetry(lat, lng, batt, acc) {
  const topic = `clms/devices/${DEVICE_ID}/telemetry`;
  const payload = {
    deviceId: DEVICE_ID,
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    accuracy: Number(acc.toFixed(1)),
    battery: Math.max(0, Math.min(100, batt)),
    timestamp: Math.floor(Date.now() / 1000)
  };

  client.publish(topic, JSON.stringify(payload), { qos: 0 }, (err) => {
    if (err) {
      console.error(`[Error] Failed to publish telemetry:`, err.message);
    } else {
      console.log(`[Telemetry Sent] Topic: ${topic}`);
      console.log(`  -> Lat: ${payload.lat}, Lng: ${payload.lng}, Battery: ${payload.battery}%, Accuracy: ±${payload.accuracy}m`);
    }
  });
}

function publishStatus(statusType, batt) {
  const topic = `clms/devices/${DEVICE_ID}/status`;
  const payload = {
    deviceId: DEVICE_ID,
    status: statusType,
    battery: batt,
    timestamp: Math.floor(Date.now() / 1000)
  };

  client.publish(topic, JSON.stringify(payload), { qos: 1 }, () => {
    console.log(`[Status Sent] Topic: ${topic} => ${statusType} (Battery: ${batt}%)`);
  });
}

client.on('connect', () => {
  console.log(' Connected to MQTT Broker successfully!\n');
  console.log('Simulator Controls:');
  console.log(' [1] Send 1x Telemetry (Safe Zone Center)');
  console.log(' [2] Step to Next Waypoint on Walking Route');
  console.log(' [3] Teleport OUT OF BOUNDS (triggers Safe Zone Breach Alert)');
  console.log(' [4] Teleport INSIDE Safe Zone');
  console.log(' [5] Simulate LOW BATTERY (15% - triggers Low Battery Alert)');
  console.log(' [6] Recharge Battery (95%)');
  console.log(' [A] Start Auto-Walking Route (publishes every 5 seconds)');
  console.log(' [S] Stop Auto-Walking');
  console.log(' [Q] Quit Simulator\n');

  // Publish initial telemetry fix
  publishTelemetry(currentLat, currentLng, battery, accuracy);

  // Setup interactive stdin commands
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');

    process.stdin.on('data', (key) => {
      const k = key.toLowerCase();
      if (k === '1') {
        publishTelemetry(currentLat, currentLng, battery, accuracy);
      } else if (k === '2') {
        pathIndex = (pathIndex + 1) % walkPath.length;
        const pt = walkPath[pathIndex];
        currentLat = pt.lat;
        currentLng = pt.lng;
        console.log(`\n Waypoint ${pathIndex + 1}/${walkPath.length}: ${pt.label}`);
        publishTelemetry(currentLat, currentLng, battery, accuracy);
      } else if (k === '3') {
        // Jump far out of bounds (600 meters away)
        currentLat = 10.767500;
        currentLng = 106.666000;
        console.log('\n Moved child outside all safe zones (~700m away)');
        publishTelemetry(currentLat, currentLng, battery, accuracy);
      } else if (k === '4') {
        // Jump back inside safe zone
        currentLat = 10.762622;
        currentLng = 106.660172;
        console.log('\n Returned child to Home center');
        publishTelemetry(currentLat, currentLng, battery, accuracy);
      } else if (k === '5') {
        battery = 14;
        console.log('\n Battery dropped to 14% (Critical)!');
        publishStatus('LOW_BATTERY', battery);
        publishTelemetry(currentLat, currentLng, battery, accuracy);
      } else if (k === '6') {
        battery = 98;
        console.log('\n Recharged battery to 98%');
        publishStatus('ONLINE', battery);
        publishTelemetry(currentLat, currentLng, battery, accuracy);
      } else if (k === 'a') {
        if (!intervalTimer) {
          console.log('\n Started auto-walking mode (publishes every 5 seconds)...');
          intervalTimer = setInterval(() => {
            pathIndex = (pathIndex + 1) % walkPath.length;
            const pt = walkPath[pathIndex];
            currentLat = pt.lat + (Math.random() - 0.5) * 0.0001;
            currentLng = pt.lng + (Math.random() - 0.5) * 0.0001;
            battery = Math.max(5, battery - 0.2);
            console.log(`\n [Auto-Walk] ${pt.label}`);
            publishTelemetry(currentLat, currentLng, battery, accuracy);
          }, 5000);
        }
      } else if (k === 's') {
        if (intervalTimer) {
          clearInterval(intervalTimer);
          intervalTimer = null;
          console.log('\n Auto-walking stopped.');
        }
      } else if (k === 'q' || key === '\u0003') { // Ctrl+C or 'q'
        console.log('\nExiting simulator. Goodbye!');
        process.exit(0);
      }
    });
  } else {
    // Non-interactive mode (e.g., CI or background task): publish 3 fixes then auto-walk
    console.log('[Non-Interactive Mode] Starting periodic telemetry broadcast...');
    setInterval(() => {
      pathIndex = (pathIndex + 1) % walkPath.length;
      const pt = walkPath[pathIndex];
      publishTelemetry(pt.lat, pt.lng, battery, accuracy);
    }, 5000);
  }
});

client.on('error', (err) => {
  console.error('[MQTT Error] Could not connect to broker:', err.message);
});
