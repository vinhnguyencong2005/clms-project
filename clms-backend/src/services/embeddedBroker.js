const net = require('net');
const aedes = require('aedes');

let aedesInstance = null;
let serverInstance = null;

/**
 * Starts an in-process MQTT broker using Aedes.
 * Allows CLMS to operate completely zero-setup without requiring an external Mosquitto installation.
 * 
 * @param {number} port 
 * @returns {Promise<{ aedes: any, server: any }>}
 */
function startEmbeddedBroker(port = 1883) {
  return new Promise((resolve) => {
    try {
      aedesInstance = aedes();
      serverInstance = net.createServer(aedesInstance.handle);

      serverInstance.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`[Embedded MQTT] Port ${port} is in use (external Mosquitto/EMQX may be active). Using existing broker.`);
        } else {
          console.error('[Embedded MQTT] Broker server error:', err.message);
        }
        resolve({ aedes: null, server: null });
      });

      serverInstance.listen(port, () => {
        console.log(`[Embedded MQTT] In-process MQTT Broker running on tcp://localhost:${port}`);

        aedesInstance.on('client', (client) => {
          if (client && client.id) {
            console.log(`[Embedded MQTT] Client connected: ${client.id}`);
          }
        });

        resolve({ aedes: aedesInstance, server: serverInstance });
      });
    } catch (err) {
      console.warn('[Embedded MQTT] Could not start embedded broker:', err.message);
      resolve({ aedes: null, server: null });
    }
  });
}

function stopEmbeddedBroker() {
  if (serverInstance) {
    serverInstance.close();
  }
}

module.exports = {
  startEmbeddedBroker,
  stopEmbeddedBroker
};
