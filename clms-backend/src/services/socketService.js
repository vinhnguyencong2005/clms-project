const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/authMiddleware');
const { Children } = require('./dbStore');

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

  // Reject connections without a valid JWT
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) {
      return next(new Error('Authentication required.'));
    }
    try {
      socket.user = jwt.verify(token, JWT_SECRET); // { id, email }
      next();
    } catch (err) {
      next(new Error('Invalid or expired token.'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[WebSocket] Client connected: ${socket.id} (parent ${socket.user.id})`);

    // Join the authenticated parent's private room automatically
    socket.join(`parent_${socket.user.id}`);

    // Kept for compatibility: only the parent's own room may be joined
    socket.on('subscribe_parent', (parentId) => {
      if (parentId !== socket.user.id) {
        console.warn(`[WebSocket] Socket ${socket.id} denied room parent_${parentId}`);
      }
    });

    // Join room for a device that belongs to this parent
    socket.on('subscribe_device', async (deviceId) => {
      if (!deviceId) return;
      const child = await Children.findOne({ deviceId });
      if (!child || child.parentId !== socket.user.id) {
        console.warn(`[WebSocket] Socket ${socket.id} denied room device_${deviceId}`);
        return;
      }
      socket.join(`device_${deviceId}`);
      console.log(`[WebSocket] Socket ${socket.id} joined room device_${deviceId}`);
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

  // Broadcast only to the owning parent's room and device subscribers
  if (child.parentId) {
    io.to(`parent_${child.parentId}`).emit('DEVICE_TELEMETRY', payload);
  }
  io.to(`device_${child.deviceId}`).emit('DEVICE_TELEMETRY', payload);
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
}

module.exports = {
  initSocket,
  getIO,
  broadcastTelemetry,
  broadcastAlert,
  broadcastDeviceStatus
};
