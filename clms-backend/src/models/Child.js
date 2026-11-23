const mongoose = require('mongoose');

const ChildSchema = new mongoose.Schema({
  deviceId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true
  },
  childName: {
    type: String,
    required: true,
    trim: true
  },
  parentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  lastLocation: {
    lat: { type: Number, default: 10.762622 },
    lng: { type: Number, default: 106.660172 },
    accuracy: { type: Number, default: 5 },
    timestamp: { type: Number, default: () => Math.floor(Date.now() / 1000) }
  },
  battery: {
    type: Number,
    default: 100,
    min: 0,
    max: 100
  },
  status: {
    type: String,
    enum: ['SAFE', 'OUT_OF_BOUNDS', 'LOW_BATTERY', 'OFFLINE'],
    default: 'SAFE'
  },
  lastSeen: {
    type: Date,
    default: Date.now
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('Child', ChildSchema);
