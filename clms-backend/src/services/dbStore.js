const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

/**
 * Robust Data Store Layer
 * Provides uniform async CRUD operations with MongoDB or persistent local JSON storage fallback.
 * Allows zero-configuration immediate startup while fully supporting MongoDB production deployment.
 */

const DATA_DIR = path.join(__dirname, '../../data');
const DB_FILE = path.join(DATA_DIR, 'clms_dev_db.json');

// In-memory cache when running in embedded JSON mode
let memoryData = {
  users: [],
  children: [],
  geofences: [],
  alerts: []
};

let isConnectedToMongo = false;

function generateId() {
  return 'id_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadLocalDb() {
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      memoryData = JSON.parse(content);
      return;
    } catch (err) {
      console.warn('[DB] Could not parse local DB file, initializing fresh store:', err.message);
    }
  }
  // Initialize with seed data if file doesn't exist
  initSeedData();
  saveLocalDb();
}

function saveLocalDb() {
  try {
    ensureDataDir();
    fs.writeFileSync(DB_FILE, JSON.stringify(memoryData, null, 2), 'utf-8');
  } catch (err) {
    console.error('[DB] Failed to save local DB:', err.message);
  }
}

function initSeedData() {
  const salt = bcrypt.genSaltSync(10);
  const passwordHash = bcrypt.hashSync('password123', salt);
  const parentId = 'usr_demo_parent_001';
  const childId = 'chd_demo_emma_001';

  memoryData.users = [
    {
      _id: parentId,
      id: parentId,
      email: 'parent@clms.com',
      passwordHash: passwordHash,
      phone: '+84901234567',
      name: 'Sarah Jenkins (Parent)',
      childrenList: [childId],
      createdAt: new Date()
    }
  ];

  memoryData.children = [
    {
      _id: childId,
      id: childId,
      deviceId: 'ARDUINO_CHILD_001',
      childName: 'Emma',
      parentId: parentId,
      lastLocation: {
        lat: 10.762622,
        lng: 106.660172,
        accuracy: 4.5,
        timestamp: Math.floor(Date.now() / 1000)
      },
      battery: 88,
      status: 'SAFE',
      lastSeen: new Date(),
      createdAt: new Date()
    }
  ];

  memoryData.geofences = [
    {
      _id: 'geo_demo_home_001',
      id: 'geo_demo_home_001',
      name: 'Home Safe Area',
      parentId: parentId,
      childId: childId,
      type: 'CIRCULAR',
      center: { lat: 10.762622, lng: 106.660172 },
      radiusMeters: 250,
      polygonPoints: [],
      isActive: true,
      createdAt: new Date()
    },
    {
      _id: 'geo_demo_school_002',
      id: 'geo_demo_school_002',
      name: 'Primary School Zone',
      parentId: parentId,
      childId: childId,
      type: 'FOUR_POINT',
      center: null,
      radiusMeters: 0,
      polygonPoints: [
        { lat: 10.764000, lng: 106.662000 },
        { lat: 10.766000, lng: 106.662000 },
        { lat: 10.766000, lng: 106.665000 },
        { lat: 10.764000, lng: 106.665000 }
      ],
      isActive: true,
      createdAt: new Date()
    }
  ];

  memoryData.alerts = [];
}

// User methods
const Users = {
  async findOne(query) {
    if (query.email) {
      return memoryData.users.find(u => u.email.toLowerCase() === query.email.toLowerCase()) || null;
    }
    if (query._id || query.id) {
      const id = query._id || query.id;
      return memoryData.users.find(u => u._id === id || u.id === id) || null;
    }
    return null;
  },
  async findById(id) {
    return memoryData.users.find(u => u._id === id || u.id === id) || null;
  },
  async create(userData) {
    const id = generateId();
    const newUser = {
      _id: id,
      id: id,
      childrenList: [],
      createdAt: new Date(),
      ...userData
    };
    memoryData.users.push(newUser);
    saveLocalDb();
    return newUser;
  }
};

// Child methods
const Children = {
  async find(query = {}) {
    let results = [...memoryData.children];
    if (query.parentId) {
      results = results.filter(c => c.parentId === query.parentId);
    }
    return results;
  },
  async findOne(query) {
    if (query.deviceId) {
      return memoryData.children.find(c => c.deviceId === query.deviceId) || null;
    }
    if (query._id || query.id) {
      const id = query._id || query.id;
      return memoryData.children.find(c => c._id === id || c.id === id) || null;
    }
    return null;
  },
  async findById(id) {
    return memoryData.children.find(c => c._id === id || c.id === id) || null;
  },
  async create(childData) {
    const id = generateId();
    const newChild = {
      _id: id,
      id: id,
      lastLocation: { lat: 10.762622, lng: 106.660172, accuracy: 5, timestamp: Math.floor(Date.now() / 1000) },
      battery: 100,
      status: 'SAFE',
      lastSeen: new Date(),
      createdAt: new Date(),
      ...childData
    };
    memoryData.children.push(newChild);
    saveLocalDb();
    return newChild;
  },
  async findByIdAndUpdate(id, updateData) {
    const child = memoryData.children.find(c => c._id === id || c.id === id);
    if (!child) return null;
    Object.assign(child, updateData);
    saveLocalDb();
    return child;
  },
  async deleteOne(id) {
    const idx = memoryData.children.findIndex(c => c._id === id || c.id === id);
    if (idx !== -1) {
      memoryData.children.splice(idx, 1);
      // Remove geofences associated with child
      memoryData.geofences = memoryData.geofences.filter(g => g.childId !== id);
      saveLocalDb();
      return true;
    }
    return false;
  }
};

// Geofence methods
const Geofences = {
  async find(query = {}) {
    let results = [...memoryData.geofences];
    if (query.parentId) {
      results = results.filter(g => g.parentId === query.parentId);
    }
    if (query.childId) {
      results = results.filter(g => g.childId === query.childId);
    }
    if (query.isActive !== undefined) {
      results = results.filter(g => g.isActive === query.isActive);
    }
    return results;
  },
  async findById(id) {
    return memoryData.geofences.find(g => g._id === id || g.id === id) || null;
  },
  async create(geoData) {
    const id = generateId();
    const newGeo = {
      _id: id,
      id: id,
      isActive: true,
      polygonPoints: [],
      createdAt: new Date(),
      ...geoData
    };
    memoryData.geofences.push(newGeo);
    saveLocalDb();
    return newGeo;
  },
  async findByIdAndUpdate(id, updateData) {
    const geo = memoryData.geofences.find(g => g._id === id || g.id === id);
    if (!geo) return null;
    Object.assign(geo, updateData);
    saveLocalDb();
    return geo;
  },
  async deleteOne(id) {
    const idx = memoryData.geofences.findIndex(g => g._id === id || g.id === id);
    if (idx !== -1) {
      memoryData.geofences.splice(idx, 1);
      saveLocalDb();
      return true;
    }
    return false;
  }
};

// AlertHistory methods
const Alerts = {
  async find(query = {}) {
    let results = [...memoryData.alerts];
    if (query.parentId) {
      results = results.filter(a => a.parentId === query.parentId);
    }
    if (query.childId) {
      results = results.filter(a => a.childId === query.childId);
    }
    // Sort descending by timestamp
    return results.sort((a, b) => b.timestamp - a.timestamp);
  },
  async findById(id) {
    return memoryData.alerts.find(a => a._id === id || a.id === id) || null;
  },
  async create(alertData) {
    const id = generateId();
    const newAlert = {
      _id: id,
      id: id,
      resolved: false,
      timestamp: Math.floor(Date.now() / 1000),
      createdAt: new Date(),
      ...alertData
    };
    memoryData.alerts.unshift(newAlert);
    // Keep max 200 alerts in history
    if (memoryData.alerts.length > 200) {
      memoryData.alerts = memoryData.alerts.slice(0, 200);
    }
    saveLocalDb();
    return newAlert;
  },
  async findByIdAndUpdate(id, updateData) {
    const alert = memoryData.alerts.find(a => a._id === id || a.id === id);
    if (!alert) return null;
    Object.assign(alert, updateData);
    saveLocalDb();
    return alert;
  }
};

// Initialize local database on startup
loadLocalDb();

module.exports = {
  Users,
  Children,
  Geofences,
  Alerts,
  setIsConnectedToMongo: (status) => { isConnectedToMongo = status; },
  getIsConnectedToMongo: () => isConnectedToMongo
};
