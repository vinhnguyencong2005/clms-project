/**
 * Children's Location Monitoring System (CLMS)
 * Hardware Edge Node Firmware for ESP32 / Arduino + GPS Module (NEO-6M / SIM7000)
 * 
 * Required Arduino IDE Libraries:
 *  - TinyGPS++ by Mikal Hart
 *  - PubSubClient by Nick O'Leary
 *  - ArduinoJson by Benoit Blanchon (v6 or v7)
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <TinyGPS++.h>
#include <ArduinoJson.h>

// ==========================================
// 1. Hardware Pin Definitions & Config
// ==========================================
#define GPS_RX_PIN 16     // Connect to GPS TX
#define GPS_TX_PIN 17     // Connect to GPS RX
#define GPS_BAUD_RATE 9600

#define BATTERY_PIN 34    // ADC pin to read battery voltage divider
#define LED_STATUS_PIN 2  // On-board LED indicator

// Device Identifier
const char* DEVICE_ID = "ARDUINO_CHILD_001";

// Wi-Fi or Cellular Credentials
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// MQTT Broker Settings
const char* MQTT_BROKER   = "192.168.1.100"; // Or domain / IP of CLMS Broker
const int   MQTT_PORT     = 1883;            // 1883 (Plain) or 8883 (TLS/MQTTS)
const char* MQTT_USER     = "";              // Optional MQTT Username
const char* MQTT_PASS     = "";              // Optional MQTT Password

// Topics
char topicTelemetry[64];
char topicStatus[64];

// ==========================================
// 2. Global Instances & Variables
// ==========================================
TinyGPSPlus gps;
HardwareSerial gpsSerial(2); // Use UART2 on ESP32

WiFiClient wifiClient;
// For TLS connections:
// WiFiClientSecure secureClient;
PubSubClient mqttClient(wifiClient);

unsigned long lastTelemetryMillis = 0;
unsigned long telemetryInterval = 5000; // Default 5 seconds
bool lowBatteryAlertSent = false;

// ==========================================
// 3. Battery Reading Helper
// ==========================================
int readBatteryPercentage() {
  // Read analog value from battery voltage divider (e.g. 2x 100k resistors for 3.7V - 4.2V LiPo)
  int raw = analogRead(BATTERY_PIN);
  float voltage = (raw / 4095.0) * 3.3 * 2.0; // Voltage divider factor 2

  // Map 3.3V (0%) to 4.2V (100%)
  int percentage = (int)(((voltage - 3.3) / (4.2 - 3.3)) * 100.0);
  if (percentage < 0) percentage = 0;
  if (percentage > 100) percentage = 100;
  return percentage;
}

// ==========================================
// 4. MQTT Connection Helper
// ==========================================
void reconnectMQTT() {
  while (!mqttClient.connected()) {
    Serial.print("[MQTT] Connecting to broker...");
    String clientId = String("CLMS_Node_") + String(DEVICE_ID) + "_" + String(random(0xffff), HEX);
    
    bool connected = false;
    if (strlen(MQTT_USER) > 0) {
      connected = mqttClient.connect(clientId.c_str(), MQTT_USER, MQTT_PASS);
    } else {
      connected = mqttClient.connect(clientId.c_str());
    }

    if (connected) {
      Serial.println(" Connected!");
      digitalWrite(LED_STATUS_PIN, HIGH);
    } else {
      Serial.print(" Failed, rc=");
      Serial.print(mqttClient.state());
      Serial.println(" Retrying in 4 seconds...");
      digitalWrite(LED_STATUS_PIN, LOW);
      delay(4000);
    }
  }
}

// ==========================================
// 5. Setup Function
// ==========================================
void setup() {
  Serial.begin(115200);
  pinMode(LED_STATUS_PIN, OUTPUT);
  pinMode(BATTERY_PIN, INPUT);

  // Initialize Topics
  snprintf(topicTelemetry, sizeof(topicTelemetry), "clms/devices/%s/telemetry", DEVICE_ID);
  snprintf(topicStatus, sizeof(topicStatus), "clms/devices/%s/status", DEVICE_ID);

  // Initialize Hardware Serial for GPS
  gpsSerial.begin(GPS_BAUD_RATE, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);
  Serial.println("[GPS] Initialized Serial communication.");

  // Connect to Network
  Serial.print("[WiFi] Connecting to: ");
  Serial.println(WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\n[WiFi] Connected with IP: " + WiFi.localIP().toString());

  // Setup MQTT
  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setBufferSize(512);
}

// ==========================================
// 6. Main Loop
// ==========================================
void loop() {
  // Feed GPS parser with incoming NMEA characters
  while (gpsSerial.available() > 0) {
    gps.encode(gpsSerial.read());
  }

  // Maintain MQTT connection
  if (!mqttClient.connected()) {
    reconnectMQTT();
  }
  mqttClient.loop();

  unsigned long currentMillis = millis();

  // Read Battery
  int battery = readBatteryPercentage();

  // Power Management logic:
  // When battery < 20%: Send low-battery status payload
  if (battery < 20 && !lowBatteryAlertSent) {
    StaticJsonDocument<256> statusDoc;
    statusDoc["deviceId"] = DEVICE_ID;
    statusDoc["status"] = "LOW_BATTERY";
    statusDoc["battery"] = battery;
    statusDoc["timestamp"] = (uint32_t)(currentMillis / 1000);

    char statusBuffer[256];
    serializeJson(statusDoc, statusBuffer);
    mqttClient.publish(topicStatus, statusBuffer, true);
    Serial.println("[Power Alert] Low Battery (<20%) status published!");
    lowBatteryAlertSent = true;
  } else if (battery >= 25) {
    lowBatteryAlertSent = false; // Reset threshold flag if recharged
  }

  // When battery < 10%: Reduce update frequency to 30 seconds
  if (battery < 10) {
    telemetryInterval = 30000; // 30 seconds
  } else {
    telemetryInterval = 5000;  // 5 seconds standard
  }

  // Check if telemetry transmission interval has elapsed
  if (currentMillis - lastTelemetryMillis >= telemetryInterval) {
    lastTelemetryMillis = currentMillis;

    // Accuracy & Quality Filtering:
    // Only transmit if location fix is valid, updated, and HDOP accuracy <= 3.0 (300 in TinyGPS++)
    bool hasValidFix = gps.location.isValid() && gps.location.age() < 2500;
    float hdop = gps.hdop.isValid() ? (gps.hdop.value() / 100.0) : 99.0;
    int satellites = gps.satellites.isValid() ? gps.satellites.value() : 0;

    if (hasValidFix && hdop <= 3.0 && satellites >= 4) {
      StaticJsonDocument<256> doc;
      doc["deviceId"]  = DEVICE_ID;
      doc["lat"]       = gps.location.lat();
      doc["lng"]       = gps.location.lng();
      doc["accuracy"]  = hdop * 3.0; // Approximate horizontal accuracy in meters
      doc["battery"]   = battery;
      doc["timestamp"] = (uint32_t)(currentMillis / 1000);

      char payloadBuffer[256];
      serializeJson(doc, payloadBuffer);

      if (mqttClient.publish(topicTelemetry, payloadBuffer)) {
        Serial.printf("[Telemetry] Published GPS: lat=%.6f, lng=%.6f, batt=%d%%, hdop=%.2f, sats=%d\n",
                      gps.location.lat(), gps.location.lng(), battery, hdop, satellites);
      } else {
        Serial.println("[Telemetry Error] Failed to publish MQTT message.");
      }
    } else {
      Serial.printf("[GPS Filtering] Waiting for high-accuracy fix. Sats=%d, HDOP=%.2f, Valid=%d\n",
                    satellites, hdop, hasValidFix ? 1 : 0);
    }
  }
}
