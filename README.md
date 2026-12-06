# CLMS — Children's Location Monitoring System

This project implements the **Children's Location Monitoring System (CLMS)** designed in [ASE-Project.md](ASE-Project.md), starting with a lightweight Kotlin Android app (`android-gps-tracker/`) to collect live GPS data from a child's smartphone.

---

## System Overview (from `ASE-Project.md`)

- **Actors**: Parents, Automated CLMS System, and Child GPS Device (smartphone).
- **Architecture**: **Layered Modular Monolith** combined with **Event-Driven Architecture (EDA)** and **Fault-Tolerant Backup Modules**.
- **Core Capabilities**:
  - Parent registration, login (password + OTP + 5-attempt lockout), password reset, and child/device pairing.
  - Safe-zone definition via **Circular Area** (center point + radius 50–2,000 m) or **4-Point Polygon**.
  - Continuous GPS telemetry with network fallback (Wi-Fi/cell), accuracy & battery reporting, and offline buffering.
  - Real-time geofence evaluation, out-of-area alerting (Push + SMS/Email fallback), and device health monitoring.

---

## 5-Phase Implementation Plan

### Phase 1 — Child GPS Collector Android App (Kotlin) `[Implemented]`
Located in [`android-gps-tracker/`](android-gps-tracker/).
- Collects live location via `FusedLocationProviderClient` (high-accuracy GPS with automatic network/Wi-Fi fallback via `LocationManager` when Google Play Services is unavailable).
- Runs as a foreground service (`FOREGROUND_SERVICE_LOCATION`) with **no manual interval override**, enforcing the CLMS automatic interval policy:
  1. **2s (Non-negotiable)** when the server flags the device as near the geofence edge (overrides low battery).
  2. **30s (Power-saving)** when battery `< 10%` (**SR1**).
  3. **10s (Default)** during normal monitoring (**Question 6**).
- Records `deviceId`, monotonic `sequenceNumber` (prevents stale/out-of-order updates per **S4**), `latitude`, `longitude`, `accuracyMeters`, `altitudeMeters`, `speedMps`, `provider`, `batteryPercent` (**SR1**), `samplingIntervalSec`, and UTC ISO-8601 `timestampUtc` (**S1**).
- Logs every point locally to CSV (`gps_session.csv`) with one-tap **Export CSV** and **Clear Log**.
- Optional **Stream to Server** toggle that `POST`s JSON telemetry to a configurable endpoint, reads server edge directives from HTTP 2xx JSON responses, and buffers unsent JSON lines locally (`pending_upload.jsonl`) when offline (**Reliability / SEC3**).

### Phase 2 — Core Backend (Layered Modular Monolith + EDA) `[Implemented]`
Located in [`backend/`](backend/) (Node.js + TypeScript + Express + `sql.js` local SQLite).
5 independent modules following `Controller -> Service -> Domain -> Repository -> Schema`:
1. **Authentication Module** (`src/modules/auth/`): Registration, login, OTP 2FA, JWT issuance, password reset, 5-attempt lockout (**SEC2**).
2. **Child Management Module** (`src/modules/children/`): Child profile registration, parent-child ownership mapping, per-device token provisioning (**SEC3**).
3. **Geofence Management Module** (`src/modules/geofences/`): Circular (50–2,000 m radius validation per **O1**) and 4-point polygon CRUD, strict parent ownership checks, re-authentication before edits/deletes, and change audit log (**SEC2**).
4. **Location Monitoring Module** (`src/modules/location/`):
   - Timestamp + sequence number deduplication (**S4**).
   - Low-accuracy filtering (`>100 m`) and `"Location Unknown"` (`>60 s`) tracking (**SR2**).
   - Haversine distance (circle) and ray-casting point-in-polygon (4-point area) checks with 5 m edge tolerance and UTC active-hour evaluation including midnight wraparound (**S1**).
   - 2-consecutive-reading confirmation within 2 s near boundaries (`<= 100 m`), returning `{ nearEdge, zoneStatus, samplingIntervalSec }` so the Android app automatically switches to **2 s** non-negotiable mode.
   - Background `DeviceStatusMonitor` checking battery `<20%` / `<10%` (**SR1**), no-fix `>60 s` (**SR2**), and offline `>10 min` (**O2**).
5. **Notification Module** (`src/modules/notifications/`): Event-driven alert persistence, real-time SSE delivery, and 10 s receipt fallback to `NotificationBackupService` (SMS/Email log fallback per **S2** & **Question 5/7**).
- **Storage**: Local SQLite (`backend/data/clms.sqlite`) with **AES-256-GCM** encrypted coordinates at rest (**SEC1**).

### Phase 3 — Parent Web UI `[Implemented]`
Located in [`backend/public/`](backend/public/) and served on the same port (`8080`) as the API.
- Login with OTP, registration, and password reset.
- Child & GPS device pairing (`child-device-01`), copyable device token, and auto-detected Android endpoint URL.
- Live Leaflet + OpenStreetMap map displaying child marker, accuracy radius circle, movement trail, and `"Location Unknown"` warning after 60 s (**SR2 / H1**).
- Interactive Circle (50–2,000 m preview) and 4-Point Polygon editor with optional UTC active hours, re-authentication modal (**SEC2**), audit log viewer, and click-to-simulate GPS test mode.
- Real-time SSE alerts panel with severity badges, delivery channel tag, and Ack / Ack All.

### Phase 4 — Event-Driven Processing, Safety & Fault Tolerance
- **Replicated Message Queue**: `GPS Location Received Event` and `Child Outside Area Event` decouple ingestion from alerting.
- **Device Status Monitor**:
  - **SR1**: Low-battery alert below 20%; power-saving mode below 10% (30s interval) + last-known location before shutdown.
  - **SR2 / O2**: No-fix alert after 60s; device-offline alert after 10 min.
- **Backup Modules (Separate Node, Core Functions Only)**: `Location Monitoring Backup Service` and `Notification Backup Service` with **SMS / Email fallback** if Push (FCM/APNs) fails (**Question 5 & Question 7**).
- **Edge Security & Failover**: Active/standby Nginx reverse proxy enforcing **TLS 1.3** (**SEC1**), IP rate limiting (**SEC3**), and JWT validation middleware.

### Phase 5 — Verification & Dependability Testing
- Unit and boundary tests for circle/polygon edge cases, floating-point precision, and UTC midnight wraparound (**S1**).
- Fault-injection drills: indoor GPS loss + accuracy rejection (**SR2**), battery <20% / <10% behavior (**SR1**), network disconnect + offline buffer replay, and primary-to-backup failover (< 5 min recovery).

---

## Quick Start: Core Backend + Parent Web UI

### 1. Run the Backend & Parent Web UI Locally
Requires **Node.js 20+** installed:
```bash
cd backend
npm install
npm test
npm run dev
```
1. Open `http://localhost:8080` in your browser -> **Register** a parent account -> **Login** (enter the Dev OTP shown in the UI/console).
2. Add a child with Device ID `child-device-01` (matching the Android app).
3. Click on the map to create a Circular or 4-Point safe zone.
4. On the Android Emulator, set **Server Endpoint** to `http://10.0.2.2:8080/api/v1/locations` (or `http://<your-PC-LAN-IP>:8080/api/v1/locations` on a physical phone over the same Wi-Fi), toggle **Stream to Server** ON, and tap **Start Live Tracking**.

---

## Quick Start: Android Live GPS Collector (`android-gps-tracker/`)

### 1. Open and Run in Android Studio
1. Open **Android Studio** -> **Open** -> select `c:\Users\ducnc\ASE\clms-project\android-gps-tracker`.
2. Let Gradle sync (uses AGP `8.7.3`, Kotlin `2.0.21`, Gradle `8.9`, `minSdk 26`, `compileSdk 35`).
3. Run on:
   - **Physical Android phone** (enable USB Debugging, walk outside or move around for live GPS fixes), or
   - **Android Emulator** (open **Extended Controls (`...`) -> Location**, pick a coordinate or import a GPX/KML route and click **Play**).

### 2. Collect and Export GPS Data
1. Grant **Location** (and **Notifications** on Android 13+) when prompted.
2. Set a **Device ID** (e.g., `child-device-01`). The sampling interval is controlled automatically (`10s` default, `30s` below `10%` battery, or `2s` non-negotiable when the server reports near-edge).
3. Tap **Start Live Tracking**. Live coordinates, accuracy, provider, speed, battery %, active interval mode, sequence number, and UTC timestamp update in real time and append to `gps_session.csv`.
4. Tap **Export CSV** to share or save the recorded dataset (`device_id,sequence_number,timestamp_utc,latitude,longitude,accuracy_m,altitude_m,speed_mps,provider,battery_pct,interval_sec`).

### 3. Optional: Stream Live JSON to a Backend Server
Toggle **Stream to Server** ON and set the endpoint URL (e.g., `http://10.0.2.2:8080/api/v1/locations` from the Android Emulator to your host PC). Each reading sends:

```json
{
  "deviceId": "child-device-01",
  "sequenceNumber": 12,
  "timestampUtc": "2026-12-06T01:55:10.123Z",
  "latitude": 10.772540,
  "longitude": 106.698020,
  "accuracyMeters": 6.5,
  "altitudeMeters": 12.0,
  "speedMps": 1.2,
  "provider": "fused",
  "batteryPercent": 87,
  "lowBattery": false,
  "samplingIntervalSec": 10
}
```

The server can force the non-negotiable **2s** near-edge mode (or return to normal policy) by replying with HTTP `200 OK` and JSON:

```json
{
  "nearEdge": true
}
```

*(Also accepted: `{"zoneStatus": "NEAR_EDGE"}` / `"OUTSIDE"` / `"SAFE"` / `"INSIDE"`, or `{"samplingIntervalSec": 2}`.)*

If the server is unreachable, points are buffered locally in `pending_upload.jsonl` and retried automatically on subsequent updates.
