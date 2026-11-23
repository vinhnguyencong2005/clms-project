const mongoose = require('mongoose');

const AlertHistorySchema = new mongoose.Schema({
  childId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Child',
    required: true,
    index: true
  },
  parentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  type: {
    type: String,
    enum: ['OUT_OF_BOUNDS', 'LOW_BATTERY', 'OFFLINE'],
    required: true
  },
  message: {
    type: String,
    required: true
  },
  location: {
    lat: { type: Number },
    lng: { type: Number }
  },
  battery: {
    type: Number
  },
  timestamp: {
    type: Number,
    default: () => Math.floor(Date.now() / 1000)
  },
  resolved: {
    type: Boolean,
    default: false
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('AlertHistory', AlertHistorySchema);
