# Children's Location Monitoring System (CLMS)

A real-time, privacy-focused IoT tracking and geofencing platform designed for parents to monitor their children's safety. Built with **React.js**, **Node.js + Express**, **Socket.io**, and **MQTT**.

---

## 🏛 System Architecture

```text
 [ Arduino / GPS Device ]  --(MQTT, TLS optional)-->  [ MQTT Broker (Aedes / Mosquitto / EMQX) ]
                                                              │
                                                       (Pub / Sub)
                                                              ▼
 [ React.js Parent Web UI ]  <--(WebSockets/REST)--  [ Node.js + Express Backend ]
                                                       (Auth, Geofence Engine, DB)
```

1. **Hardware Tracker (Edge Node)**:
   - Reads GPS NMEA sentences from u-blox NEO-6M / SIM7000 via Serial using TinyGPS++.
   - Filters fixes by accuracy (HDOP $\le 3.0$) and satellite count ($\ge 4$).
   - Publishes GPS coordinates & battery levels over MQTT every 5–10s.
   - Power management: triggers low-battery status if $< 20\%$, throttles to 30s interval if $< 10\%$.
2. **Backend**:
   - Subscribes to `clms/devices/+/telemetry` and `clms/devices/+/status`.
   - Runs the **Geofence Processing Engine**:
     - **Circular zones**: Haversine distance formula ($\text{Distance} \le \text{Radius} \implies \text{Safe}$).
     - **4-Point zones**: Ray-Casting (Point-in-Polygon) algorithm.
   - Pushes instantaneous WebSocket events (`ALERT_OUT_OF_BOUNDS`, `ALERT_LOW_BATTERY`) to connected parents.
   - Zero-dependency ready: data is stored in a persistent local JSON file (`clms-backend/data/clms_dev_db.json`). Mongoose schemas for MongoDB are prepared in `src/models/` but not wired in yet. Includes an in-process embedded MQTT broker for local testing.
3. **Parent Web Portal (React.js)**:
   - Real-time Leaflet OpenStreetMap with live marker pulse and GPS accuracy circle.
   - Interactive Geofence Drawer: click-to-draw circular safe zones and 4-point bounding polygons.
   - Real-time toast alerts with synthesized Web Audio alarm chimes.
   - Integrated hardware simulator panel right on the dashboard.

---

## 🚀 Quick Start Guide

### Prerequisites
- Node.js **v20+** & npm (`npm run dev` uses `concurrently`, which does not run on Node 18)

### 1. Install dependencies and configure
```bash
cd clms-project
npm install
npm install --prefix clms-backend
npm install --prefix clms-frontend
npm install --prefix simulator
cp clms-backend/.env.example clms-backend/.env
```

### 2. Launch All Services (Backend & Frontend)
Run the root command to launch both servers concurrently:
```bash
npm run dev
```

If you are stuck on Node 18, start the two servers in separate terminals instead:
```bash
cd clms-backend && node src/server.js    # terminal 1
cd clms-frontend && npx vite             # terminal 2
```

This starts:
- **Backend API & WebSockets**: `http://localhost:5000`
- **Embedded MQTT Broker**: `tcp://localhost:1883`
- **React Frontend**: `http://localhost:3000`

---

## 🔑 Pre-configured Demo Account

| Email | Password | Linked Child | Device ID |
|-------|----------|--------------|-----------|
| `parent@clms.com` | `password123` | Emma | `ARDUINO_CHILD_001` |

> *Tip: On the Login screen, click **"Fill Pre-configured Demo Account"** to log in with a single click.*

---

## 🧪 Testing with the Hardware Simulator

You don't need physical hardware to test the system! You can simulate GPS movement in two ways:

### Option A: Using the In-Browser Dashboard Simulator
1. Open `http://localhost:3000` and sign in.
2. Scroll to the **"Hardware & GPS Live Simulator"** card under the map.
3. Click:
   - **Move Inside Zone**: Returns coordinates to safe home center.
   - **Trigger Breach Alert**: Teleports child ~700m away, firing `ALERT_OUT_OF_BOUNDS`.
   - **Low Battery**: Drops tracker battery to 14%, firing `ALERT_LOW_BATTERY`.
   - **Start Auto-Walk**: Automatically walks a route crossing the safe zone boundary every 4s.

### Option B: Using the Node.js CLI Simulator
In a separate terminal:
```bash
npm run simulator
```
Interactive terminal controls:
- Press `[1]`: Send 1x Telemetry (Safe Zone Center)
- `[2]`: Step along realistic neighborhood walking route
- `[3]`: Teleport outside safe zone (breach)
- `[4]`: Teleport back inside safe zone
- `[5]`: Simulate Low Battery (14%)
- `[A]`: Start auto-walking mode

---

## ✅ Running the End-to-End Test

```bash
cd clms-backend
node tests/verifyE2E.js
```
It starts the broker and API, logs in as the demo parent, publishes telemetry inside and outside the safe zone over MQTT, and checks that an `OUT_OF_BOUNDS` alert is stored. Note that it writes to `data/clms_dev_db.json`. (`npm test` currently only loads the math utilities.)

---

## 📡 MQTT Topic & Payload Specifications

### 1. Telemetry Topic
`clms/devices/{deviceId}/telemetry`

**Payload (JSON)**:
```json
{
  "deviceId": "ARDUINO_CHILD_001",
  "lat": 10.762622,
  "lng": 106.660172,
  "accuracy": 4.5,
  "battery": 88,
  "timestamp": 1700726400
}
```

### 2. Device Status Topic
`clms/devices/{deviceId}/status`

**Payload (JSON)**:
```json
{
  "deviceId": "ARDUINO_CHILD_001",
  "status": "LOW_BATTERY",
  "battery": 15,
  "timestamp": 1700726400
}
```

---

## 📐 Mathematical Geofence Algorithms

### 1. Circular Safe Zone (Haversine Distance)
Computes the great-circle distance between child $(lat_1, lng_1)$ and safe zone center $(lat_2, lng_2)$:

$$\Delta\phi = (lat_2 - lat_1) \cdot \frac{\pi}{180}, \quad \Delta\lambda = (lng_2 - lng_1) \cdot \frac{\pi}{180}$$

$$a = \sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)$$

$$d = 2 R \cdot \text{atan2}(\sqrt{a}, \sqrt{1 - a})$$

$$\text{If } d \le \text{radiusMeters} \implies \textbf{Inside Safe Zone}$$

### 2. Four-Point Safe Zone (Ray-Casting Algorithm)
Casts an imaginary horizontal ray from coordinate $(lat, lng)$ to infinity and tests intersections with each of the 4 polygon segments:

$$\text{Intersections is Odd} \implies \textbf{Inside Polygon}$$

---

## 🛠 Project Directory Structure

```text
clms-project/
├── clms-backend/
│   ├── src/
│   │   ├── config/          # Database connection attempt & MQTT config
│   │   ├── controllers/     # Auth, Children, Geofences, Notifications
│   │   ├── middleware/      # JWT validation, Rate limiters
│   │   ├── models/          # Mongoose schemas (prepared, not used yet)
│   │   ├── services/        # MQTT Listener, Geofence Engine, Socket.io, Embedded Aedes Broker
│   │   ├── utils/           # Haversine distance & Ray-Casting math utilities
│   │   ├── app.js           # Express app setup
│   │   └── server.js        # Server bootstrapper
│   └── package.json
├── clms-frontend/
│   ├── src/
│   │   ├── components/      # Leaflet Map, NotificationToast, Navbar, SimulatorControls
│   │   ├── context/         # AuthContext with auto token verification
│   │   ├── pages/           # Dashboard, GeofenceManager, ChildProfile, Login, Register
│   │   ├── services/        # Axios API client, Socket.io client
│   │   └── utils/           # Web Audio alert tone synthesizer
│   └── package.json
├── hardware/
│   ├── clms_gps_node/
│   │   └── clms_gps_node.ino # Complete Arduino/ESP32 C++ firmware
│   └── README.md             # Hardware wiring & flashing guide
├── simulator/
│   ├── deviceSimulator.js    # Interactive CLI edge node simulator
│   └── package.json
├── package.json              # Monorepo task runner (npm run dev)
└── README.md
```

---

## 🔌 REST API Endpoints

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| `POST` | `/api/auth/register` | Register new parent account | No |
| `POST` | `/api/auth/login` | Sign in & receive JWT token | No |
| `GET`  | `/api/auth/me` | Fetch authenticated parent profile | Yes |
| `GET`  | `/api/children` | List linked children and devices | Yes |
| `POST` | `/api/children` | Link new child / device | Yes |
| `PUT`  | `/api/children/:id` | Update child name / device ID | Yes |
| `DELETE` | `/api/children/:id` | Remove child and associated fences | Yes |
| `POST` | `/api/children/:id/simulate-location` | Push mock location fix | Yes |
| `GET`  | `/api/geofences` | Fetch configured safe zones | Yes |
| `POST` | `/api/geofences` | Create Circular or 4-Point zone | Yes |
| `PUT`  | `/api/geofences/:id` | Toggle active / update boundaries | Yes |
| `DELETE` | `/api/geofences/:id` | Delete geofence | Yes |
| `GET`  | `/api/notifications` | Fetch security alert logs | Yes |
| `PUT`  | `/api/notifications/:id/resolve` | Mark alert as acknowledged | Yes |
