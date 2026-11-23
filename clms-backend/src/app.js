const express = require('express');
const cors = require('cors');
const { apiLimiter, authLimiter } = require('./middleware/rateLimiter');
const { authenticateJWT } = require('./middleware/authMiddleware');

const authController = require('./controllers/authController');
const childController = require('./controllers/childController');
const geofenceController = require('./controllers/geofenceController');
const notificationController = require('./controllers/notificationController');

const app = express();

// Global Middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/api/', apiLimiter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    system: 'Children Location Monitoring System (CLMS) Backend',
    timestamp: new Date().toISOString()
  });
});

// Authentication Routes
app.post('/api/auth/register', authLimiter, authController.register);
app.post('/api/auth/login', authLimiter, authController.login);
app.get('/api/auth/me', authenticateJWT, authController.getCurrentUser);

// Children / Devices Routes
app.get('/api/children', authenticateJWT, childController.getChildren);
app.post('/api/children', authenticateJWT, childController.addChild);
app.put('/api/children/:id', authenticateJWT, childController.updateChild);
app.delete('/api/children/:id', authenticateJWT, childController.deleteChild);
app.post('/api/children/:id/simulate-location', authenticateJWT, childController.simulateLocation);

// Geofence Management Routes
app.get('/api/geofences', authenticateJWT, geofenceController.getGeofences);
app.post('/api/geofences', authenticateJWT, geofenceController.createGeofence);
app.put('/api/geofences/:id', authenticateJWT, geofenceController.updateGeofence);
app.delete('/api/geofences/:id', authenticateJWT, geofenceController.deleteGeofence);

// Notification Alert Routes
app.get('/api/notifications', authenticateJWT, notificationController.getNotifications);
app.put('/api/notifications/:id/resolve', authenticateJWT, notificationController.resolveNotification);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Cannot ${req.method} ${req.originalUrl}` });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('[App Error]', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

module.exports = app;
