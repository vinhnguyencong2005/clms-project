const { Children, Geofences } = require('../services/dbStore');
const { processGeofences } = require('../services/geofenceEngine');
const { broadcastTelemetry } = require('../services/socketService');

/**
 * Get all children monitored by the logged-in parent
 */
async function getChildren(req, res) {
  try {
    const parentId = req.user.id;
    const children = await Children.find({ parentId });
    res.json({ success: true, children });
  } catch (err) {
    console.error('[ChildController] getChildren error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch children.' });
  }
}

/**
 * Link a new child / GPS device to the parent
 */
async function addChild(req, res) {
  try {
    const parentId = req.user.id;
    const { deviceId, childName, initialLat, initialLng } = req.body;

    if (!deviceId || !childName) {
      return res.status(400).json({ success: false, message: 'Device ID and Child Name are required.' });
    }

    // Check if device is already registered
    const existing = await Children.findOne({ deviceId: deviceId.trim() });
    if (existing) {
      return res.status(409).json({ success: false, message: `Device ID '${deviceId}' is already registered to a child.` });
    }

    const lat = typeof initialLat === 'number' ? initialLat : 10.762622;
    const lng = typeof initialLng === 'number' ? initialLng : 106.660172;

    const newChild = await Children.create({
      deviceId: deviceId.trim(),
      childName: childName.trim(),
      parentId: parentId,
      lastLocation: {
        lat,
        lng,
        accuracy: 4.5,
        timestamp: Math.floor(Date.now() / 1000)
      },
      battery: 100,
      status: 'SAFE'
    });

    res.status(201).json({ success: true, child: newChild });
  } catch (err) {
    console.error('[ChildController] addChild error:', err);
    res.status(500).json({ success: false, message: 'Failed to link child device.' });
  }
}

/**
 * Update child details
 */
async function updateChild(req, res) {
  try {
    const { id } = req.params;
    const { childName, deviceId } = req.body;

    const child = await Children.findById(id);
    if (!child) {
      return res.status(404).json({ success: false, message: 'Child not found.' });
    }

    if (child.parentId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Unauthorized to modify this child record.' });
    }

    const updateData = {};
    if (childName) updateData.childName = childName.trim();
    if (deviceId) updateData.deviceId = deviceId.trim();

    const updated = await Children.findByIdAndUpdate(id, updateData);
    res.json({ success: true, child: updated });
  } catch (err) {
    console.error('[ChildController] updateChild error:', err);
    res.status(500).json({ success: false, message: 'Failed to update child.' });
  }
}

/**
 * Delete child and their geofences
 */
async function deleteChild(req, res) {
  try {
    const { id } = req.params;
    const child = await Children.findById(id);
    if (!child) {
      return res.status(404).json({ success: false, message: 'Child not found.' });
    }

    if (child.parentId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Unauthorized to delete this child.' });
    }

    await Children.deleteOne(id);
    res.json({ success: true, message: 'Child and associated geofences removed.' });
  } catch (err) {
    console.error('[ChildController] deleteChild error:', err);
    res.status(500).json({ success: false, message: 'Failed to delete child.' });
  }
}

/**
 * Direct simulation endpoint: updates location and tests geofence rules immediately
 */
async function simulateLocation(req, res) {
  try {
    const { id } = req.params;
    const { lat, lng, accuracy, battery } = req.body;

    const child = await Children.findById(id);
    if (!child) {
      return res.status(404).json({ success: false, message: 'Child not found.' });
    }

    if (child.parentId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Unauthorized to simulate this child.' });
    }

    const telemetry = {
      lat: typeof lat === 'number' ? lat : child.lastLocation.lat,
      lng: typeof lng === 'number' ? lng : child.lastLocation.lng,
      accuracy: accuracy || 4.0,
      battery: battery !== undefined ? battery : child.battery,
      timestamp: Math.floor(Date.now() / 1000)
    };

    // Update DB
    const updated = await Children.findByIdAndUpdate(id, {
      lastLocation: telemetry,
      battery: telemetry.battery,
      lastSeen: new Date()
    });

    // Run geofence evaluation
    const evaluation = await processGeofences(updated, telemetry);

    // Broadcast over WebSocket
    broadcastTelemetry(updated, telemetry);

    res.json({
      success: true,
      message: 'Simulated location processed.',
      telemetry,
      evaluation
    });
  } catch (err) {
    console.error('[ChildController] simulateLocation error:', err);
    res.status(500).json({ success: false, message: 'Failed to simulate location.' });
  }
}

module.exports = {
  getChildren,
  addChild,
  updateChild,
  deleteChild,
  simulateLocation
};
