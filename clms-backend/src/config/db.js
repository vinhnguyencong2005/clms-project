const mongoose = require('mongoose');
const { setIsConnectedToMongo } = require('../services/dbStore');

const connectDB = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/clms';
  try {
    console.log(`[DB] Attempting MongoDB connection: ${uri}...`);
    // Connect with a short timeout so local dev without mongod doesn't stall
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 2000
    });
    console.log('[DB] MongoDB connected successfully.');
    setIsConnectedToMongo(true);
  } catch (err) {
    console.warn(`[DB] MongoDB connection skipped (${err.message}). Using persistent local JSON database fallback.`);
    setIsConnectedToMongo(false);
  }
};

module.exports = connectDB;
