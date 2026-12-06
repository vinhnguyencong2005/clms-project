import fs from "fs";
import path from "path";
import initSqlJs, { Database, SqlValue } from "sql.js";
import { config } from "../config";

let dbInstance: Database | null = null;

/** Initializes the local SQLite database via sql.js and ensures all CLMS schemas exist. */
export async function initDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;

  const SQL = await initSqlJs();
  const dir = path.dirname(config.DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (fs.existsSync(config.DB_PATH)) {
    const fileBuffer = fs.readFileSync(config.DB_PATH);
    dbInstance = new SQL.Database(fileBuffer);
  } else {
    dbInstance = new SQL.Database();
  }

  createSchemas(dbInstance);
  saveToDisk();
  return dbInstance;
}

function requireDb(): Database {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call initDatabase() first.");
  }
  return dbInstance;
}

function createSchemas(db: Database): void {
  db.run(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS parents (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until_utc TEXT,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_challenges (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      purpose TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at_utc TEXT NOT NULL,
      consumed INTEGER NOT NULL DEFAULT 0,
      created_at_utc TEXT NOT NULL,
      FOREIGN KEY (parent_id) REFERENCES parents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS children (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      device_id TEXT NOT NULL UNIQUE,
      device_token TEXT NOT NULL,
      manual_interval_sec INTEGER,
      created_at_utc TEXT NOT NULL,
      FOREIGN KEY (parent_id) REFERENCES parents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS geofences (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      center_lat REAL,
      center_lng REAL,
      radius_meters REAL,
      points_json TEXT,
      active_start_utc TEXT,
      active_end_utc TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at_utc TEXT NOT NULL,
      updated_at_utc TEXT NOT NULL,
      FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS geofence_audit_logs (
      id TEXT PRIMARY KEY,
      geofence_id TEXT NOT NULL,
      child_id TEXT NOT NULL,
      parent_id TEXT NOT NULL,
      action TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at_utc TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS location_points (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      sequence_number INTEGER NOT NULL,
      lat_enc TEXT NOT NULL,
      lng_enc TEXT NOT NULL,
      accuracy_meters REAL NOT NULL,
      altitude_meters REAL NOT NULL,
      speed_mps REAL NOT NULL,
      provider TEXT NOT NULL,
      battery_percent INTEGER NOT NULL,
      sampling_interval_sec INTEGER NOT NULL,
      zone_status TEXT NOT NULL,
      distance_to_edge_m REAL,
      timestamp_utc TEXT NOT NULL,
      received_at_utc TEXT NOT NULL,
      FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_location_points_child_ts
      ON location_points(child_id, received_at_utc DESC);

    CREATE TABLE IF NOT EXISTS device_state (
      child_id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL UNIQUE,
      last_sequence_number INTEGER NOT NULL DEFAULT 0,
      last_timestamp_utc TEXT,
      last_received_utc TEXT,
      last_valid_fix_utc TEXT,
      consecutive_outside_count INTEGER NOT NULL DEFAULT 0,
      last_zone_status TEXT NOT NULL DEFAULT 'UNKNOWN',
      last_battery_percent INTEGER NOT NULL DEFAULT -1,
      last_outside_alert_utc TEXT,
      last_low_battery_alert_utc TEXT,
      last_critical_battery_alert_utc TEXT,
      last_no_fix_alert_utc TEXT,
      last_offline_alert_utc TEXT,
      FOREIGN KEY (child_id) REFERENCES children(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      child_id TEXT,
      type TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      delivered_via TEXT NOT NULL,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      created_at_utc TEXT NOT NULL,
      FOREIGN KEY (parent_id) REFERENCES parents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_parent_ts
      ON notifications(parent_id, created_at_utc DESC);
  `);

  // Idempotent migration for existing SQLite databases
  const tableInfo = db.exec("PRAGMA table_info(children);");
  if (tableInfo.length > 0) {
    const nameColIdx = tableInfo[0].columns.indexOf("name");
    const colNames = tableInfo[0].values.map((row) => String(row[nameColIdx]));
    if (!colNames.includes("manual_interval_sec")) {
      db.run("ALTER TABLE children ADD COLUMN manual_interval_sec INTEGER;");
    }
  }
}

/** Atomically writes the in-memory SQLite database to disk. */
export function saveToDisk(): void {
  const db = requireDb();
  const data = db.export();
  const buffer = Buffer.from(data);
  const tmpPath = `${config.DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, config.DB_PATH);
}

/** Executes a write statement and persists changes to disk. */
export function dbRun(sql: string, params: SqlValue[] = [], persist = true): void {
  const db = requireDb();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    stmt.step();
  } finally {
    stmt.free();
  }
  if (persist) {
    saveToDisk();
  }
}

/** Returns the first matching row or null. */
export function dbGet<T>(sql: string, params: SqlValue[] = []): T | null {
  const db = requireDb();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    if (stmt.step()) {
      return stmt.getAsObject() as unknown as T;
    }
    return null;
  } finally {
    stmt.free();
  }
}

/** Returns all matching rows. */
export function dbAll<T>(sql: string, params: SqlValue[] = []): T[] {
  const db = requireDb();
  const stmt = db.prepare(sql);
  const rows: T[] = [];
  try {
    stmt.bind(params);
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as unknown as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}
