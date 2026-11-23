const mongoose = require('mongoose');

const GeofenceSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    default: 'Safe Zone'
  },
  parentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  childId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Child',
    required: true,
    index: true
  },
  type: {
    type: String,
    enum: ['CIRCULAR', 'FOUR_POINT'],
    required: true,
    default: 'CIRCULAR'
  },
  // Used if type === 'CIRCULAR'
  center: {
    lat: { type: Number },
    lng: { type: Number }
  },
  radiusMeters: {
    type: Number,
    default: 100
  },
  // Used if type === 'FOUR_POINT'
  polygonPoints: [{
    lat: { type: Number, required: true },
    lng: { type: Number, required: true }
  }],
  isActive: {
    type: Boolean,
    default: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('Geofence', GeofenceSchema);
