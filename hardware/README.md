# CLMS Hardware Edge Node (Arduino / ESP32)

This directory contains the firmware code for the child tracker hardware device.

## Hardware Components
1. **Microcontroller**: ESP32 Dev Board (or ESP8266 / Arduino with SIM7000/SIM800L module).
2. **GPS Module**: u-blox NEO-6M / NEO-8M or ATGM336H with active ceramic antenna.
3. **Power Supply**: 3.7V Li-Po battery (e.g. 1000mAh) or USB power bank.
4. **Resistors**: 2x 100kΩ resistors for the battery voltage divider.

---

## Wiring Diagram

| ESP32 Pin | GPS Module (NEO-6M) | Description |
|-----------|---------------------|-------------|
| 3.3V / 5V | VCC                 | Power Supply |
| GND       | GND                 | Ground |
| GPIO 16   | TX                  | Hardware Serial RX2 |
| GPIO 17   | RX                  | Hardware Serial TX2 |

### Battery Voltage Divider:
- Li-Po (+) ── [ 100kΩ ] ──┬── [ 100kΩ ] ── GND
                          │
                       GPIO 34 (ADC1)

---

## Arduino IDE Setup
1. Open Arduino IDE.
2. Go to **Tools > Manage Libraries...** and install:
   - **TinyGPS++** by Mikal Hart
   - **PubSubClient** by Nick O'Leary
   - **ArduinoJson** by Benoit Blanchon (v6 or v7)
3. Open `clms_gps_node.ino`.
4. Update the Wi-Fi credentials:
   ```cpp
   const char* WIFI_SSID     = "YOUR_WIFI";
   const char* WIFI_PASSWORD = "YOUR_PASSWORD";
   const char* MQTT_BROKER   = "192.168.1.50"; // IP of your CLMS Backend
   ```
5. Select Board: **ESP32 Dev Module** and click **Upload**.

---

## Power Management Logic
- **Normal Mode**: Telemetry transmitted every 5 seconds.
- **Battery < 20%**: Device emits a retained low battery alert payload to `clms/devices/{deviceId}/status`.
- **Battery < 10%**: Device scales down update frequency to every 30 seconds and enters light-sleep between cycles to preserve critical power for emergency tracking.
