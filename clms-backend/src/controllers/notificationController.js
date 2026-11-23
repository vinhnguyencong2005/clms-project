const { Alerts } = require('../services/dbStore');

/**
 * Fetch alert notifications for parent
 */
async function getNotifications(req, res) {
  try {
    const parentId = req.user.id;
    const { childId } = req.query;

    const query = { parentId };
    if (childId) {
      query.childId = childId;
    }

    const alerts = await Alerts.find(query);
    res.json({ success: true, notifications: alerts });
  } catch (err) {
    console.error('[NotificationController] getNotifications error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch notifications.' });
  }
}

/**
 * Mark alert as acknowledged / resolved
 */
async function resolveNotification(req, res) {
  try {
    const { id } = req.params;
    const updated = await Alerts.findByIdAndUpdate(id, { resolved: true });
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    res.json({ success: true, notification: updated });
  } catch (err) {
    console.error('[NotificationController] resolveNotification error:', err);
    res.status(500).json({ success: false, message: 'Failed to update notification.' });
  }
}

module.exports = {
  getNotifications,
  resolveNotification
};
