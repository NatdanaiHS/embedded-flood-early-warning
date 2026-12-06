// ESP32 WiFi bridge for the STM32 flood node
//
//   STM32 --USART1--> ESP32 : JSON telemetry line every 500 ms
//   ESP32 --MQTT----> NETPIE: @shadow/data/update (dashboard) + @msg/alert on state change
//   NETPIE --@msg/cmd--> ESP32 --UART--> STM32 : PING/MUTE/UNMUTE/TEST/ZERO/CFG h w c
//   Optional: Telegram message when the state changes.
//
// Anything typed in the USB serial monitor is also forwarded to the STM32,
// so the whole link can be tested before the cloud is set up.
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "secrets.h"

#ifndef STM_RX_PIN
#define STM_RX_PIN 16
#endif
#ifndef STM_TX_PIN
#define STM_TX_PIN 17
#endif

static const char *MQTT_HOST = "mqtt.netpie.io";
static const uint16_t MQTT_PORT = 1883;
static const uint32_t SHADOW_PERIOD_MS = 2000;   // NETPIE shadow write rate
static const uint32_t STM_TIMEOUT_MS = 3000;     // no line for 3 s = STM32 offline

static const char *STATE_TEXT[] = {"NORMAL", "WATCH", "ALERT"};

HardwareSerial StmSerial(1);
WiFiClient netClient;
PubSubClient mqtt(netClient);

static String stmLine, usbLine;
static uint32_t lastStmMs = 0, lastShadowMs = 0, lastWifiTry = 0, lastMqttTry = 0;
static int lastState = -1;
static bool stmOnline = false;

struct Telemetry {
  float dist_cm = 0, level_cm = 0, rate_cm_min = 0;
  long eta_s = -1;
  int wet = 0, state = 0, muted = 0;
  unsigned long uptime = 0;
  bool valid = false;
} tel;

static bool cloudEnabled() { return strlen(NETPIE_CLIENT_ID) > 0; }
static bool telegramEnabled() { return strlen(TELEGRAM_BOT_TOKEN) > 0 && strlen(TELEGRAM_CHAT_ID) > 0; }

static void sendToStm(const String &cmd) {
  StmSerial.print(cmd);
  StmSerial.print('\n');
  Serial.printf("[->STM] %s\n", cmd.c_str());
}

// ---------- Telegram ----------
static String urlEncode(const String &s) {
  String out;
  char buf[4];
  for (size_t i = 0; i < s.length(); i++) {
    char c = s[i];
    if (isalnum((unsigned char)c) || c == '-' || c == '_' || c == '.' || c == '~') out += c;
    else { snprintf(buf, sizeof buf, "%%%02X", (unsigned char)c); out += buf; }
  }
  return out;
}

static void telegramNotify(const String &text) {
  if (!telegramEnabled() || WiFi.status() != WL_CONNECTED) return;
  WiFiClientSecure tls;
  tls.setInsecure();  // demo project: skip certificate pinning
  HTTPClient http;
  String url = String("https://api.telegram.org/bot") + TELEGRAM_BOT_TOKEN +
               "/sendMessage?chat_id=" + TELEGRAM_CHAT_ID + "&text=" + urlEncode(text);
  if (http.begin(tls, url)) {
    int code = http.GET();
    Serial.printf("[telegram] HTTP %d\n", code);
    http.end();
  }
}

// ---------- MQTT ----------
static String lastCmd, lastCmdTopic;
static void publishShadow();
static void onMqttMessage(char *topic, byte *payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];
  msg.trim();
  Serial.printf("[mqtt] %s: %s\n", topic, msg.c_str());
  String t(topic);
  // REST API delivers on "@msg/cmd"; NETPIE dashboard buttons may use other
  // message/private prefixes, so accept any topic whose last segment is "cmd".
  if (t == "@msg/cmd" || t.endsWith("/cmd")) {
    String up = msg;
    up.toUpperCase();
    if (up == "PING" || up == "MUTE" || up == "UNMUTE" || up == "TEST" || up == "ZERO" || up.startsWith("CFG ")) {
      sendToStm(up);
      lastCmd = up;
      lastCmdTopic = t;
      publishShadow();
    } else {
      Serial.println("[mqtt] ignored unknown command");
    }
  }
}

static void publishShadow() {
  if (!mqtt.connected()) return;
  JsonDocument doc;
  JsonObject d = doc["data"].to<JsonObject>();
  d["stm32_online"] = stmOnline;
  if (tel.valid) {
    d["distance_cm"] = tel.dist_cm;
    d["level_cm"] = tel.level_cm;
    d["rate_cm_min"] = tel.rate_cm_min;
    d["eta_min"] = tel.eta_s < 0 ? -1.0f : tel.eta_s / 60.0f;
    d["wet_raw"] = tel.wet;
    d["state"] = tel.state;
    d["state_text"] = STATE_TEXT[constrain(tel.state, 0, 2)];
    d["muted"] = tel.muted;
    d["stm32_uptime_s"] = tel.uptime;
  }
  if (lastCmd.length()) {
    d["last_cmd"] = lastCmd;
    d["last_cmd_topic"] = lastCmdTopic;
  }
  char buf[512];
  size_t n = serializeJson(doc, buf, sizeof buf);
  mqtt.publish("@shadow/data/update", (const uint8_t *)buf, n);
}

static void ensureConnections() {
  uint32_t now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (now - lastWifiTry > 10000 || lastWifiTry == 0) {
      lastWifiTry = now;
      Serial.printf("[wifi] connecting to %s\n", WIFI_SSID);
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASS);
    }
    return;
  }
  if (!cloudEnabled() || mqtt.connected()) return;
  if (now - lastMqttTry < 5000 && lastMqttTry != 0) return;
  lastMqttTry = now;
  Serial.print("[mqtt] connecting to NETPIE... ");
  if (mqtt.connect(NETPIE_CLIENT_ID, NETPIE_TOKEN, NETPIE_SECRET)) {
    Serial.println("ok");
    mqtt.subscribe("@msg/#");
    mqtt.subscribe("@private/#");
  } else {
    Serial.printf("failed rc=%d\n", mqtt.state());
  }
}

// ---------- STM32 line handling ----------
static void handleStmLine(const String &line) {
  lastStmMs = millis();
  if (!stmOnline) {
    stmOnline = true;
    Serial.println("[stm] online");
  }
  Serial.printf("[<-STM] %s\n", line.c_str());

  JsonDocument doc;
  if (deserializeJson(doc, line)) return;      // not JSON, just log it
  if (!doc["st"].is<int>()) {                   // ack / err / boot message
    if (mqtt.connected()) mqtt.publish("@msg/ack", line.c_str());
    return;
  }

  tel.dist_cm = doc["dist"].as<float>() / 10.0f;
  tel.level_cm = doc["lvl"].as<float>() / 10.0f;
  tel.rate_cm_min = doc["rate"].as<float>() / 10.0f;
  tel.eta_s = doc["eta"].as<long>();
  tel.wet = doc["wet"].as<int>();
  tel.state = doc["st"].as<int>();
  tel.muted = doc["mute"].as<int>();
  tel.uptime = doc["up"].as<unsigned long>();
  tel.valid = true;

  if (tel.state != lastState) {
    char text[160];
    if (tel.eta_s > 0)
      snprintf(text, sizeof text, "[Flood node] %s - level %.1f cm, rising %.1f cm/min, critical in ~%ld min",
               STATE_TEXT[constrain(tel.state, 0, 2)], tel.level_cm, tel.rate_cm_min, tel.eta_s / 60);
    else
      snprintf(text, sizeof text, "[Flood node] %s - level %.1f cm, water probe %d",
               STATE_TEXT[constrain(tel.state, 0, 2)], tel.level_cm, tel.wet);
    Serial.println(text);
    if (mqtt.connected()) mqtt.publish("@msg/alert", text);
    if (lastState != -1) telegramNotify(text);  // skip the boot-time "change"
    lastState = tel.state;
    publishShadow();                            // push state changes immediately
  }
}

static void readLines(Stream &in, String &acc, void (*onLine)(const String &)) {
  while (in.available()) {
    char c = (char)in.read();
    if (c == '\n' || c == '\r') {
      if (acc.length()) { onLine(acc); acc = ""; }
    } else if (acc.length() < 200) {
      acc += c;
    }
  }
}

static void onUsbLine(const String &line) { sendToStm(line); }

void setup() {
  Serial.begin(115200);
  StmSerial.begin(115200, SERIAL_8N1, STM_RX_PIN, STM_TX_PIN);
  delay(200);
  Serial.printf("\nESP32 bridge: STM32 UART RX=%d TX=%d, cloud=%s, telegram=%s\n",
                STM_RX_PIN, STM_TX_PIN, cloudEnabled() ? "NETPIE" : "off",
                telegramEnabled() ? "on" : "off");
  WiFi.mode(WIFI_STA);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(512);
}

void loop() {
  ensureConnections();
  mqtt.loop();

  readLines(StmSerial, stmLine, handleStmLine);
  readLines(Serial, usbLine, onUsbLine);

  uint32_t now = millis();
  if (stmOnline && now - lastStmMs > STM_TIMEOUT_MS) {
    stmOnline = false;
    Serial.println("[stm] OFFLINE (no data for 3 s) - check wiring / common GND");
    publishShadow();
  }
  if (now - lastShadowMs >= SHADOW_PERIOD_MS) {
    lastShadowMs = now;
    publishShadow();
  }
}
