import { io } from 'socket.io-client';

let socket = null;

export function connectSocket(parentId) {
  if (socket && socket.connected) {
    if (parentId) {
      socket.emit('subscribe_parent', parentId);
    }
    return socket;
  }

  // Connect to the same origin (Vite proxy will forward /socket.io to backend)
  socket = io(window.location.origin, {
    // Read the token on every (re)connect so the server can verify the parent
    auth: (cb) => cb({ token: localStorage.getItem('clms_token') }),
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 10,
    reconnectionDelay: 2000
  });

  socket.on('connect', () => {
    console.log('[WebSocket] Connected to CLMS server. Socket ID:', socket.id);
    if (parentId) {
      socket.emit('subscribe_parent', parentId);
    }
  });

  socket.on('connect_error', (err) => {
    console.warn('[WebSocket] Connection rejected:', err.message);
  });

  socket.on('disconnect', (reason) => {
    console.log('[WebSocket] Disconnected from server:', reason);
  });

  return socket;
}

export function getSocket() {
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
