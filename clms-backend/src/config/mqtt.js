module.exports = {
  brokerUrl: process.env.MQTT_BROKER_URL || 'mqtt://127.0.0.1:1883',
  useEmbeddedBroker: process.env.USE_EMBEDDED_BROKER !== 'false',
  embeddedPort: parseInt(process.env.EMBEDDED_MQTT_PORT || '1883', 10),
  options: {
    clientId: process.env.MQTT_CLIENT_ID || `clms_backend_${Math.random().toString(16).slice(2, 8)}`,
    clean: true,
    connectTimeout: 5000,
    reconnectPeriod: 3000,
    username: process.env.MQTT_USERNAME || undefined,
    password: process.env.MQTT_PASSWORD || undefined
  },
  topics: {
    telemetry: 'clms/devices/+/telemetry',
    status: 'clms/devices/+/status'
  }
};
