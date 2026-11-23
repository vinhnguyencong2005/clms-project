const { Geofences, Children } = require('../services/dbStore');
const { validatePolygon } = require('../utils/rayCasting');

/**
 * Get all geofences for parent
 */
async function getGeofences(req, res) {
  try {
    const parentId = req.user.id;
    const { childId } = req.query;

    const query = { parentId };
    if (childId) {
      query.childId = childId;
    }

    const geofences = await Geofences.find(query);
    res.json({ success: true, geofences });
  } catch (err) {
    console.error('[GeofenceController] getGeofences error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch geofences.' });
  }
}

/**
 * Create a new Geofence (CIRCULAR or FOUR_POINT)
 */
async function createGeofence(req, res) {
  try {
    const parentId = req.user.id;
    const { name, childId, type, center, radiusMeters, polygonPoints, isActive } = req.body;

    if (!name || !childId || !type) {
      return res.status(400).json({ success: false, message: 'Name, childId, and type are required.' });
    }

    if (!['CIRCULAR', 'FOUR_POINT'].includes(type)) {
      return res.status(400).json({ success: false, message: "Type must be either 'CIRCULAR' or 'FOUR_POINT'." });
    }

    // Verify child belongs to parent
    const child = await Children.findById(childId);
    if (!child || child.parentId !== parentId) {
      return res.status(403).json({ success: false, message: 'Child not found or does not belong to you.' });
    }

    const fenceData = {
      name: name.trim(),
      parentId,
      childId,
      type,
      isActive: isActive !== undefined ? isActive : true
    };

    if (type === 'CIRCULAR') {
      if (!center || typeof center.lat !== 'number' || typeof center.lng !== 'number') {
        return res.status(400).json({ success: false, message: 'Circular geofence requires center { lat, lng }.' });
      }
      const radius = Number(radiusMeters);
      if (isNaN(radius) || radius <= 0) {
        return res.status(400).json({ success: false, message: 'radiusMeters must be a positive number.' });
      }
      fenceData.center = { lat: center.lat, lng: center.lng };
      fenceData.radiusMeters = radius;
      fenceData.polygonPoints = [];
    } else if (type === 'FOUR_POINT') {
      const validation = validatePolygon(polygonPoints, 4);
      if (!validation.valid) {
        return res.status(400).json({ success: false, message: validation.error });
      }
      fenceData.polygonPoints = polygonPoints.map(p => ({ lat: Number(p.lat), lng: Number(p.lng) }));
      fenceData.center = null;
      fenceData.radiusMeters = 0;
    }

    const newGeofence = await Geofences.create(fenceData);
    res.status(201).json({ success: true, geofence: newGeofence });
  } catch (err) {
    console.error('[GeofenceController] createGeofence error:', err);
    res.status(500).json({ success: false, message: 'Failed to create geofence.' });
  }
}

/**
 * Update an existing Geofence
 */
async function updateGeofence(req, res) {
  try {
    const { id } = req.params;
    const fence = await Geofences.findById(id);

    if (!fence) {
      return res.status(404).json({ success: false, message: 'Geofence not found.' });
    }

    if (fence.parentId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Unauthorized to modify this geofence.' });
    }

    const { name, isActive, center, radiusMeters, polygonPoints } = req.body;
    const updateData = {};

    if (name !== undefined) updateData.name = name.trim();
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);

    if (fence.type === 'CIRCULAR') {
      if (center && typeof center.lat === 'number' && typeof center.lng === 'number') {
        updateData.center = center;
      }
      if (radiusMeters !== undefined) {
        const radius = Number(radiusMeters);
        if (radius > 0) updateData.radiusMeters = radius;
      }
    } else if (fence.type === 'FOUR_POINT') {
      if (polygonPoints) {
        const validation = validatePolygon(polygonPoints, 4);
        if (!validation.valid) {
          return res.status(400).json({ success: false, message: validation.error });
        }
        updateData.polygonPoints = polygonPoints.map(p => ({ lat: Number(p.lat), lng: Number(p.lng) }));
      }
    }

    const updated = await Geofences.findByIdAndUpdate(id, updateData);
    res.json({ success: true, geofence: updated });
  } catch (err) {
    console.error('[GeofenceController] updateGeofence error:', err);
    res.status(500).json({ success: false, message: 'Failed to update geofence.' });
  }
}

/**
 * Delete a Geofence
 */
async function deleteGeofence(req, res) {
  try {
    const { id } = req.params;
    const fence = await Geofences.findById(id);

    if (!fence) {
      return res.status(404).json({ success: false, message: 'Geofence not found.' });
    }

    if (fence.parentId !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Unauthorized to delete this geofence.' });
    }

    await Geofences.deleteOne(id);
    res.json({ success: true, message: 'Geofence deleted successfully.' });
  } catch (err) {
    console.error('[GeofenceController] deleteGeofence error:', err);
    res.status(500).json({ success: false, message: 'Failed to delete geofence.' });
  }
}

module.exports = {
  getGeofences,
  createGeofence,
  updateGeofence,
  deleteGeofence
};
