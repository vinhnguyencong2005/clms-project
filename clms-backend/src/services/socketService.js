let io = null;

/**
 * Socket.io Service
 * Manages WebSocket connections and real-time broadcasting to React clients.
 */
function initSocket(server) {
  const { Server } = require('socket.io');
  io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket) => {
    console.log(`[WebSocket] Client connected: ${socket.id}`);

    // Join room for specific parent to receive private alerts
    socket.on('subscribe_parent', (parentId) => {
      if (parentId) {
        socket.join(`parent_${parentId}`);
        console.log(`[WebSocket] Socket ${socket.id} joined room parent_${parentId}`);
      }
    });

    // Join room for specific device
    socket.on('subscribe_device', (deviceId) => {
      if (deviceId) {
        socket.join(`device_${deviceId}`);
        console.log(`[WebSocket] Socket ${socket.id} joined room device_${deviceId}`);
      }
    });

    socket.on('disconnect', () => {
      console.log(`[WebSocket] Client disconnected: ${socket.id}`);
    });
  });

  return io;
}

function getIO() {
  if (!io) {
    throw new Error('Socket.io has not been initialized. Call initSocket(server) first.');
  }
  return io;
}

/**
 * Broadcasts child GPS telemetry to all connected parents and device subscribers.
 */
function broadcastTelemetry(child, telemetry) {
  if (!io) return;
  const payload = {
    childId: child._id || child.id,
    deviceId: child.deviceId,
    childName: child.childName,
    parentId: child.parentId,
    location: {
      lat: telemetry.lat,
      lng: telemetry.lng,
      accuracy: telemetry.accuracy,
      timestamp: telemetry.timestamp || Math.floor(Date.now() / 1000)
    },
    battery: telemetry.battery,
    status: child.status,
    timestamp: Date.now()
  };

  // Broadcast to parent's room and global telemetry channel
  if (child.parentId) {
    io.to(`parent_${child.parentId}`).emit('DEVICE_TELEMETRY', payload);
  }
  io.to(`device_${child.deviceId}`).emit('DEVICE_TELEMETRY', payload);
  io.emit('TELEMETRY_UPDATE', payload);
}

/**
 * Broadcasts high-priority alerts (OUT_OF_BOUNDS, LOW_BATTERY) to parent.
 */
function broadcastAlert(parentId, alertData) {
  if (!io) return;
  console.log(`[WebSocket] Pushing alert to parent_${parentId}:`, alertData.type);
  if (parentId) {
    io.to(`parent_${parentId}`).emit('ALERT_EVENT', alertData);
  }
  // Also emit globally for any active dashboard listener
  io.emit('ALERT_EVENT', alertData);
}

/**
 * Broadcasts device status changes (e.g. low battery status, offline).
 */
function broadcastDeviceStatus(child, statusPayload) {
  if (!io) return;
  const payload = {
    childId: child._id || child.id,
    deviceId: child.deviceId,
    ...statusPayload,
    timestamp: Date.now()
  };
  if (child.parentId) {
    io.to(`parent_${child.parentId}`).emit('DEVICE_STATUS', payload);
  }
  io.emit('DEVICE_STATUS', payload);
}

module.exports = {
  initSocket,
  getIO,
  broadcastTelemetry,
  broadcastAlert,
  broadcastDeviceStatus
};
