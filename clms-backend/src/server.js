require('dotenv').config();
const http = require('http');
const app = require('./app');
const connectDB = require('./config/db');
const { initSocket } = require('./services/socketService');
const { startEmbeddedBroker } = require('./services/embeddedBroker');
const { startMQTTService } = require('./services/mqttService');
const mqttConfig = require('./config/mqtt');

const PORT = process.env.PORT || 5000;

async function bootstrap() {
  console.log('----------------------------------------------------');
  console.log('  Children Location Monitoring System (CLMS) Server');
  console.log('----------------------------------------------------');

  // 1. Connect to Database (MongoDB or persistent JSON store)
  await connectDB();

  // 2. Start Embedded MQTT Broker (if configured)
  if (mqttConfig.useEmbeddedBroker) {
    try {
      await startEmbeddedBroker(mqttConfig.embeddedPort);
    } catch (err) {
      console.warn('[Server] Embedded MQTT broker could not be started:', err.message);
    }
  }

  // 3. Create HTTP Server & initialize WebSockets
  const server = http.createServer(app);
  initSocket(server);
  console.log('[WebSocket] Socket.io service initialized.');

  // 4. Start MQTT Subscriber client (with slight delay for broker readiness)
  setTimeout(() => {
    startMQTTService();
  }, 500);

  // 5. Start listening for incoming HTTP & WebSocket requests
  server.listen(PORT, () => {
    console.log(`[Server] CLMS Backend running on http://localhost:${PORT}`);
    console.log(`[Server] Health check: http://localhost:${PORT}/api/health`);
    console.log('----------------------------------------------------');
  });
}

bootstrap().catch((err) => {
  console.error('[Server Fatal] Failed to bootstrap server:', err);
  process.exit(1);
});
