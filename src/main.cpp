// pio run --target upload  --environment esp32s3_seed  # USB
// pio run --target uploadfs  --environment esp32s3_seed  # USB


#include <WiFi.h>
#include <WebServer.h>
#include "FS.h"
#include "LittleFS.h"
#include <ArduinoJson.h>
#include <time.h>
#include <ArduinoOTA.h>
#include <Preferences.h>

// WiFi Configuration - Runtime variables
String ap_ssid = "PLC-Control";
String ap_password = "plc123456";
String sta_ssid = "";
String sta_password = "";
bool wifi_ap_enabled = true;
bool wifi_sta_enabled = false;

// Preferences object for persistent storage
Preferences preferences;

// Hardware Configuration
// #define PLC_SERIAL_RX 16
// #define PLC_SERIAL_TX 17
#define PLC_BAUD_RATE 115200
#define LED_RED   21 //4  // red LED on esp32-2432s028
#define LED_GREEN 21 // 16   // green LED on esp32-2432s028
#define LED_BLUE  21 //17    // blue LED on esp32-2432s028

// Communication settings
#define COMMAND_TIMEOUT 100
#define MAX_RESPONSE_LENGTH 1024
#define HEARTBEAT_INTERVAL 30000

WebServer server(80);
HardwareSerial plcSerial(0);

// Global state
bool plcConnected = false;
unsigned long lastPlcCommunication = 0;
String lastPlcResponse = "";
bool ledState = false;
unsigned long lastHeartbeat = 0;
unsigned long lastWiFiCheck = 0;
unsigned long lastWiFiReconnect = 0;
#define WIFI_CHECK_INTERVAL 10000      // Check WiFi every 10 seconds
#define WIFI_RECONNECT_INTERVAL 30000   // Wait 30 seconds between reconnect attempts

// PLC Communication Class
class PLCController {
private:
  String commandBuffer = "";
  bool waitingForResponse = false;
  unsigned long commandStartTime = 0;
  
public:
  bool initializeSerial() {
    plcSerial.begin(PLC_BAUD_RATE); //, SERIAL_8N1, PLC_SERIAL_RX, PLC_SERIAL_TX);
    // Serial.println("PLC UART initialized");
    return true;
  }
  
  bool connectToPLC() {
    // Serial.println("Attempting to connect to PLC...");
    
    // Send INFO command to test connection
    String response = sendCommand("*IDN?", 100);
    if (response.length() > 0 && !response.startsWith("ERROR")) {
      plcConnected = true;
      lastPlcCommunication = millis();
      // Serial.println("PLC connection established");
      return true;
    }
    
    // Serial.println("PLC connection failed");
    return false;
  }
  
  void disconnectFromPLC() {
    plcConnected = false;
    // Serial.println("PLC disconnected");
  }
  
  String sendCommand(String command, int timeout = COMMAND_TIMEOUT) {
    if (!plcConnected && command != "*IDN?") {
      return "ERROR: PLC not connected";
    }
    
    // Clear any pending data
    while (plcSerial.available()) {
      plcSerial.read();
    }
    
    // Send command
    plcSerial.print(command);
    if (!command.endsWith("\r\n") && !command.endsWith("\r")) {
      plcSerial.print("\r\n");
    }
    
    // Serial.println("Sent to PLC: " + command);
    
    // Determine if this is a multi-line command (case-insensitive)
    String cmdUpper = command;
    cmdUpper.toUpperCase();
    cmdUpper.trim();
    bool isMultiLineCommand = (cmdUpper == "LIST" || cmdUpper == "?");
    
    // Wait for response
    String response = "";
    unsigned long startTime = millis();
    
    while (millis() - startTime < timeout) {
      if (plcSerial.available()) {
        char c = plcSerial.read();
        response += c;
        
        // Check for response terminators based on command type
        if (isMultiLineCommand) {
          // For LIST and ?, read until ">" is found
          if (c == '>') {
            // Continue reading for a bit to catch any trailing characters
            unsigned long endTime = millis();
            while (millis() - endTime < 100 && plcSerial.available()) {
              response += (char)plcSerial.read();
            }
            break;
          }
        } else {
          // For single-line commands, check for common terminators
          if (response.endsWith("\r\n") || response.endsWith("\n") || 
              response.endsWith("OK") || response.endsWith("ERROR")) {
            break;
          }
        }
        
        // Prevent buffer overflow
        if (response.length() > MAX_RESPONSE_LENGTH) {
          break;
        }
      }
      delay(1);
    }
    
    response.trim();
    if (response.length() > 0) {
      lastPlcCommunication = millis();
      // Serial.println("PLC response: " + response);
    } else {
      // Serial.println("PLC timeout - no response");
      return "ERROR: Command timeout";
    }
    
    lastPlcResponse = response;
    return response;
  }
  
  void setPlcClock() {
    struct tm timeinfo;
    if (!getLocalTime(&timeinfo)) {
      // Serial.println("Failed to obtain time");
      return;
    }
    
    // Format and send TIME command
    char timeCmd[50];
    sprintf(timeCmd, "TIME %02d %02d %02d\r\n", 
            timeinfo.tm_hour, timeinfo.tm_min, timeinfo.tm_sec);
    sendCommand(timeCmd, 2000);
    
    delay(100);
    
    // Format and send DATE command  
    char dateCmd[50];
    sprintf(dateCmd, "DATE %02d %02d %02d\r", 
            timeinfo.tm_mday, timeinfo.tm_mon + 1, timeinfo.tm_year - 100);
    sendCommand(dateCmd, 2000);
    
    // Serial.println("PLC clock set to current time");
  }
  
  bool isConnected() {
    return plcConnected && (millis() - lastPlcCommunication < 30000);
  }
  
  void heartbeat() {
    if (plcConnected && (millis() - lastHeartbeat > HEARTBEAT_INTERVAL)) {
      String response = sendCommand("*IDN?", 100);
      lastHeartbeat = millis();
      
      if (response.startsWith("ERROR") || response.length() == 0) {
        // Connection might be lost
        if (millis() - lastPlcCommunication > 60000) {
          plcConnected = false;
          // Serial.println("PLC connection lost - heartbeat failed");
        }
      }
    }
  }
};

PLCController plc;

// Function declarations
void setupWiFi();
void setupOTA();
void setupWebServer();
void setupAPIEndpoints();
void handleFileUpload();

// HTML Content (compressed/minified version)
const char* html_content = R"rawliteral(
<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>PLC Control - ESP32</title>
<script>
// Note: This would contain the compressed version of plc_control_esp32.html
// For development, ESP32 can serve the full HTML file from LittleFS
window.location = '/plc_control_esp32.html';
</script>
</head><body>Loading PLC Control Interface...</body></html>
)rawliteral";

void setup() {
  // Initialize USB CDC Serial for ESP32-S3
  Serial.begin(115200);
  delay(1000); // Wait for USB CDC to initialize
  
  Serial.println("\n\n======================");
  Serial.println("ESP32-S3 PLC Control");
  Serial.println("======================");
  
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
  digitalWrite(LED_RED, HIGH);
  digitalWrite(LED_GREEN, HIGH);
  digitalWrite(LED_BLUE, HIGH);
  
  Serial.println("Initializing LittleFS...");
  
  // Initialize LittleFS
  if (!LittleFS.begin(true)) {
    Serial.println("ERROR: LittleFS initialization failed");
    return;
  }
  Serial.println("LittleFS initialized successfully");
  
  // Initialize PLC communication
  Serial.println("Initializing PLC serial...");
  plc.initializeSerial();
  
  // Setup WiFi
  setupWiFi();
  
  // Setup OTA updates
  setupOTA();
  
  // Setup NTP for time synchronization
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  
  // Setup web server routes
  Serial.println("Setting up web server...");
  setupWebServer();
  
  server.begin();
  delay(3000);
  
  Serial.println("\n======================");
  Serial.println("SERVER STARTED!");
  Serial.println("======================");
  if (wifi_ap_enabled) {
    Serial.println("Access Point: " + ap_ssid);
    Serial.println("AP IP: " + WiFi.softAPIP().toString());
  }
  if (wifi_sta_enabled && WiFi.status() == WL_CONNECTED) {
    Serial.println("Station IP: " + WiFi.localIP().toString());
  }
  Serial.println("======================\n");
}

void setupWiFi() {
  // Load WiFi settings from preferences
  preferences.begin("wifi", false);
  ap_ssid = preferences.getString("ap_ssid", "PLC-Control");
  ap_password = preferences.getString("ap_pass", "plc123456");
  sta_ssid = preferences.getString("sta_ssid", "");
  sta_password = preferences.getString("sta_pass", "");
  wifi_ap_enabled = preferences.getBool("ap_enabled", true);
  wifi_sta_enabled = preferences.getBool("sta_enabled", false);
  preferences.end();
  
  Serial.println("\n=== WiFi Configuration Loaded ===");
  Serial.println("AP Enabled: " + String(wifi_ap_enabled));
  Serial.print("AP SSID: '");
  Serial.print(ap_ssid);
  Serial.println("'");
  Serial.println("AP Password length: " + String(ap_password.length()));
  Serial.println("STA Enabled: " + String(wifi_sta_enabled));
  Serial.print("STA SSID: '");
  Serial.print(sta_ssid);
  Serial.println("'");
  Serial.println("STA Password length: " + String(sta_password.length()));
  if (sta_password.length() > 0) {
    Serial.println("STA Password starts with: " + sta_password.substring(0, 1) + "...");
  }
  
  // VALIDATE STA CONFIGURATION - Disable if invalid
  if (wifi_sta_enabled) {
    if (sta_ssid.length() == 0 || sta_ssid.indexOf('\0') != sta_ssid.length() || sta_ssid.length() > 32) {
      Serial.println("WARNING: Invalid STA SSID detected! Disabling STA mode.");
      wifi_sta_enabled = false;
      sta_ssid = "";
      sta_password = "";
      // Save corrected settings
      preferences.begin("wifi", false);
      preferences.putBool("sta_enabled", false);
      preferences.putString("sta_ssid", "");
      preferences.putString("sta_pass", "");
      preferences.end();
    }
  }
  
  // FAILSAFE: If both modes are disabled, force AP mode ON
  if (!wifi_ap_enabled && !wifi_sta_enabled) {
    Serial.println("WARNING: Both modes disabled! Forcing AP mode ON");
    wifi_ap_enabled = true;
  }
  
  // Disable WiFi persistence to avoid flash wear
  WiFi.persistent(false);
  
  // Configure WiFi mode based on settings
  if (wifi_ap_enabled && wifi_sta_enabled) {
    Serial.println("Mode: AP+STA");
    WiFi.mode(WIFI_AP_STA);
  } else if (wifi_ap_enabled) {
    Serial.println("Mode: AP only");
    WiFi.mode(WIFI_AP);
  } else if (wifi_sta_enabled) {
    Serial.println("Mode: STA only");
    WiFi.mode(WIFI_STA);
  }
  
  Serial.print("WiFi mode set to: ");
  Serial.println(WiFi.getMode());
  
  // Start Access Point FIRST for immediate availability
  if (wifi_ap_enabled) {
    Serial.println("\n=== Starting Access Point ===");
    Serial.print("ap_ssid: '");
    Serial.print(ap_ssid);
    Serial.println("'");
    Serial.print("ap_password.length(): ");
    Serial.println(ap_password.length());
    
    // Use channel 1 by default for better compatibility
    // Max connections: 4, Hidden: false
    bool apStarted = false;
    
    if (ap_password.length() >= 8) {
      // Start with password
      Serial.println("Starting AP with password...");
      apStarted = WiFi.softAP(ap_ssid.c_str(), ap_password.c_str(), 1, 0, 4);
      Serial.print("softAP result (with password): ");
      Serial.println(apStarted ? "true" : "false");
    } else {
      // Start open network (no password)
      Serial.println("Starting AP open (no password)...");
      apStarted = WiFi.softAP(ap_ssid.c_str(), nullptr, 1, 0, 4);
      Serial.print("softAP result (open network): ");
      Serial.println(apStarted ? "true" : "false");
    }
    
    if (apStarted) {
      Serial.println("✓ Access Point started successfully!");
      Serial.println("AP IP address: " + WiFi.softAPIP().toString());
      Serial.print("AP network count: ");
      Serial.println(WiFi.softAPgetStationNum());
    } else {
      Serial.println("✗ FAILED to start Access Point!");
      // Try again without parameters
      delay(500);
      apStarted = WiFi.softAP(ap_ssid.c_str());
      Serial.print("Retry softAP result: ");
      Serial.println(apStarted ? "true" : "false");
      if (apStarted) {
        Serial.println("✓ Access Point started on retry!");
        Serial.println("Retry AP IP: " + WiFi.softAPIP().toString());
      }
    }
    delay(500); // Give AP time to stabilize
  }
  
  // Try to connect to WiFi network (non-blocking approach)
  if (wifi_sta_enabled && sta_ssid.length() > 0) {
    Serial.println("\n=== WiFi Station Mode ===");
    Serial.println("Connecting to SSID: " + sta_ssid);
    Serial.println("Password length: " + String(sta_password.length()));
    
    // Configure station settings
    WiFi.setAutoReconnect(true);
    WiFi.begin(sta_ssid.c_str(), sta_password.c_str());
    
    // Very short wait - just check once quickly, then let it continue in background
    delay(1000);  // Give it 1 second to start connecting
    
    if (WiFi.status() == WL_CONNECTED) {
      Serial.println("WiFi connected successfully!");
      Serial.println("IP address: " + WiFi.localIP().toString());
      Serial.println("Signal strength (RSSI): " + String(WiFi.RSSI()) + " dBm");
      Serial.println("Channel: " + String(WiFi.channel()));
      
      // If AP is running, try to match its channel to STA for better stability
      if (wifi_ap_enabled) {
        Serial.println("Note: AP and STA running on channel " + String(WiFi.channel()));
      }
    } else {
      Serial.println("WiFi connection in progress in background");
      Serial.print("Initial status code: ");
      Serial.println(WiFi.status());
      if (wifi_ap_enabled) {
        Serial.println("AP mode available at " + WiFi.softAPIP().toString());
      }
    }
  }
  
  Serial.println("\n=== WiFi Setup Complete ===");
  if (wifi_ap_enabled) {
    Serial.println("AP Mode: " + WiFi.softAPIP().toString());
  }
  if (wifi_sta_enabled && WiFi.status() == WL_CONNECTED) {
    Serial.println("STA Mode: " + WiFi.localIP().toString());
  }
}

// Reconnect to WiFi (can be called from API)
bool reconnectWiFi() {
  Serial.println("=== reconnectWiFi called ===");
  Serial.print("wifi_sta_enabled: ");
  Serial.println(wifi_sta_enabled);
  Serial.print("sta_ssid: '");
  Serial.print(sta_ssid);
  Serial.println("'");
  Serial.print("sta_ssid.length(): ");
  Serial.println(sta_ssid.length());
  Serial.print("sta_ssid.c_str(): '");
  Serial.print(sta_ssid.c_str());
  Serial.println("'");
  
  if (!wifi_sta_enabled || sta_ssid.length() == 0) {
    Serial.println("STA mode not enabled or no SSID configured");
    return false;
  }
  
  Serial.println("\n=== Testing WiFi Connection ===");
  Serial.println("SSID: " + sta_ssid);
  Serial.print("Password length: ");
  Serial.println(sta_password.length());
  
  // If already connected, just report success
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("Already connected!");
    Serial.println("IP address: " + WiFi.localIP().toString());
    Serial.println("Signal strength: " + String(WiFi.RSSI()) + " dBm");
    return true;
  }
  
  // Ensure we're in the correct mode
  if (wifi_ap_enabled) {
    Serial.println("Mode: AP+STA (preserving AP)");
    WiFi.mode(WIFI_AP_STA);
  } else {
    Serial.println("Mode: STA only");
    WiFi.mode(WIFI_STA);
  }
  
  // Disconnect any existing connection before attempting new connection
  WiFi.disconnect(true);
  delay(1000);
  
  // Start connection attempt (non-blocking)
  Serial.println("Starting connection attempt...");
  WiFi.begin(sta_ssid.c_str(), sta_password.c_str());
  
  // Don't wait - let it connect in background
  Serial.println("Connection started in background");
  return true;  // Return true to indicate attempt started
}

// Save WiFi configuration to preferences
void saveWiFiConfig() {
  // Validate data before saving
  if (sta_ssid.indexOf('\0') != sta_ssid.length() || sta_ssid.length() > 32) {
    Serial.println("WARNING: Attempted to save invalid STA SSID, clearing it");
    sta_ssid = "";
    wifi_sta_enabled = false;
  }
  
  Serial.println("=== Saving WiFi Config ===");
  Serial.println("AP SSID: " + ap_ssid);
  Serial.println("AP Password length: " + String(ap_password.length()));
  Serial.println("STA SSID: " + sta_ssid);
  Serial.println("STA Password length: " + String(sta_password.length()));
  Serial.println("STA Enabled: " + String(wifi_sta_enabled));
  
  preferences.begin("wifi", false);
  preferences.putString("ap_ssid", ap_ssid);
  preferences.putString("ap_pass", ap_password);
  preferences.putString("sta_ssid", sta_ssid);
  preferences.putString("sta_pass", sta_password);
  preferences.putBool("ap_enabled", wifi_ap_enabled);
  preferences.putBool("sta_enabled", wifi_sta_enabled);
  preferences.end();
  
  Serial.println("WiFi config saved to preferences");
}

// Reset WiFi configuration to defaults (preserves STA settings)
void resetWiFiConfig() {
  // Only reset AP settings, keep STA settings
  ap_ssid = "PLC-Control";
  ap_password = "plc123456";
  wifi_ap_enabled = true;
  
  Serial.println("=== Reset WiFi Config ===");
  Serial.print("Setting ap_ssid to: '");
  Serial.print(ap_ssid);
  Serial.println("'");
  Serial.print("Setting ap_password to: '");
  Serial.print(ap_password);
  Serial.println("'");
  
  // Save only the AP settings, preserving STA settings
  preferences.begin("wifi", false);
  preferences.putString("ap_ssid", ap_ssid);
  preferences.putString("ap_pass", ap_password);
  preferences.putBool("ap_enabled", wifi_ap_enabled);
  // Don't touch STA settings
  preferences.end();
  
  Serial.println("WiFi config reset and saved");
}

void setupOTA() {
  // OTA hostname
  ArduinoOTA.setHostname("ESP32-PLC-Control");
  
  // OTA password (optional but recommended)
  ArduinoOTA.setPassword("plc123456");
  
  // OTA callbacks
  ArduinoOTA.onStart([]() {
    String type;
    if (ArduinoOTA.getCommand() == U_FLASH) {
      type = "sketch";
    } else { // U_SPIFFS
      type = "filesystem";
      // Unmount filesystem if updating SPIFFS/LittleFS
      LittleFS.end();
    }
    // Serial.println("Start updating " + type);
    // Turn on LED to indicate OTA in progress
    digitalWrite(LED_BLUE, LOW);
  });
  
  ArduinoOTA.onEnd([]() {
    // Serial.println("\nEnd");
    digitalWrite(LED_BLUE, HIGH);
  });
  
  ArduinoOTA.onProgress([](unsigned int progress, unsigned int total) {
    // Serial.printf("Progress: %u%%\r", (progress / (total / 100)));
    // Blink LED during update
    digitalWrite(LED_BLUE, (millis() % 200) < 100 ? LOW : HIGH);
  });
  
  ArduinoOTA.onError([](ota_error_t error) {
    // Serial.printf("Error[%u]: ", error);
    if (error == OTA_AUTH_ERROR) {
      // Serial.println("Auth Failed");
    } else if (error == OTA_BEGIN_ERROR) {
      // Serial.println("Begin Failed");
    } else if (error == OTA_CONNECT_ERROR) {
      // Serial.println("Connect Failed");
    } else if (error == OTA_RECEIVE_ERROR) {
      // Serial.println("Receive Failed");
    } else if (error == OTA_END_ERROR) {
      // Serial.println("End Failed");
    }
    // Flash LED rapidly on error
    for (int i = 0; i < 10; i++) {
      digitalWrite(LED_BLUE, LOW);
      delay(100);
      digitalWrite(LED_BLUE, HIGH);
      delay(100);
    }
  });
  
  ArduinoOTA.begin();
  // Serial.println("OTA ready");
  // Serial.println("Hostname: ESP32-PLC-Control");
}

void setupWebServer() {
  // CORS headers for all responses
  server.enableCORS(true);
  
  // Serve main HTML interface
  server.on("/", HTTP_GET, []() {
    File file = LittleFS.open("/plc_control_esp32.html", "r");
    if (file) {
      server.streamFile(file, "text/html");
      file.close();
    } else {
      // Fallback to embedded HTML
      server.send(200, "text/html", html_content);
    }
  });
  
  // Handle favicon.ico to prevent error spam
  server.on("/favicon.ico", HTTP_GET, []() {
    server.send(204); // 204 No Content - suppresses browser errors
  });
  
  // API Endpoints
  setupAPIEndpoints();
  
  // Handle 404 - try to serve from LittleFS first
  server.onNotFound([]() {
    String path = server.uri();
    
    // List of optional paths that may not exist (plugins, actions, etc.)
    // Don't log errors for these
    bool isOptionalPath = path.startsWith("/actions/") || 
                          path.startsWith("/plugins/") ||
                          path.startsWith("/hmi/") ||
                          path.endsWith(".map");
    
    // Try to serve file from LittleFS
    if (LittleFS.exists(path)) {
      File file = LittleFS.open(path, "r");
      if (file) {
        String contentType = "text/plain";
        
        // Determine content type based on file extension
        if (path.endsWith(".html")) contentType = "text/html";
        else if (path.endsWith(".css")) contentType = "text/css";
        else if (path.endsWith(".js")) contentType = "application/javascript";
        else if (path.endsWith(".json")) contentType = "application/json";
        else if (path.endsWith(".png")) contentType = "image/png";
        else if (path.endsWith(".gif")) contentType = "image/gif";
        else if (path.endsWith(".jpg") || path.endsWith(".jpeg")) contentType = "image/jpeg";
        else if (path.endsWith(".ico")) contentType = "image/x-icon";
        else if (path.endsWith(".svg")) contentType = "image/svg+xml";
        else if (path.endsWith(".txt")) contentType = "text/plain";
        
        server.streamFile(file, contentType);
        file.close();
        return;
      }
    }
    
    // File not found - only log if not an optional path
    if (!isOptionalPath) {
      Serial.println("404 Not Found: " + path);
    }
    
    // Send appropriate response
    if (path.endsWith(".js") || path.endsWith(".json")) {
      // Return empty object/array for missing plugins/actions
      String emptyResponse = path.endsWith(".json") ? "{}" : "// File not found";
      server.send(404, "application/javascript", emptyResponse);
    } else {
      server.send(404, "text/plain", "Not found: " + path);
    }
  });
}

void setupAPIEndpoints() {
  // Connect to PLC
  server.on("/api/connect", HTTP_POST, []() {
    DynamicJsonDocument response(512);
    
    bool success = plc.connectToPLC();
    response["success"] = success;
    
    if (success) {
      response["message"] = "Connected to PLC successfully";
      String plcInfo = plc.sendCommand("*IDN?", 3000);
      if (plcInfo.length() > 0 && !plcInfo.startsWith("ERROR")) {
        response["plc_info"] = plcInfo;
      }
    } else {
      response["message"] = "Failed to connect to PLC";
    }
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  // Disconnect from PLC
  server.on("/api/disconnect", HTTP_POST, []() {
    plc.disconnectFromPLC();
    
    DynamicJsonDocument response(256);
    response["success"] = true;
    response["message"] = "Disconnected from PLC";
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  // Send generic command
  server.on("/api/command", HTTP_POST, []() {
    DynamicJsonDocument request(512);
    DynamicJsonDocument response(2048);  // Increased size for multi-line responses
    
    if (server.hasArg("plain")) {
      deserializeJson(request, server.arg("plain"));
      
      if (request.containsKey("command")) {
        String command = request["command"];
        
        // Use longer timeout for multi-line commands (case-insensitive)
        String cmdUpper = command;
        cmdUpper.toUpperCase();
        cmdUpper.trim();
        int timeout = (cmdUpper == "LIST" || cmdUpper == "?") ? 5000 : COMMAND_TIMEOUT;
        
        String plcResponse = plc.sendCommand(command, timeout);
        
        response["success"] = !plcResponse.startsWith("ERROR");
        response["message"] = plcResponse.startsWith("ERROR") ? "Command failed" : "Command sent successfully";
        response["response"] = plcResponse;
        
        // For multi-line commands, also provide the response as an array of lines
        if (cmdUpper == "LIST" || cmdUpper == "?") {
          JsonArray lines = response.createNestedArray("lines");
          String tempResponse = plcResponse;
          int startPos = 0;
          int endPos = 0;
          
          while ((endPos = tempResponse.indexOf('\n', startPos)) != -1) {
            String line = tempResponse.substring(startPos, endPos);
            line.replace("\r", "");  // Remove carriage returns
            if (line.length() > 0) {
              lines.add(line);
            }
            startPos = endPos + 1;
          }
          // Add the last line if any
          if (startPos < tempResponse.length()) {
            String line = tempResponse.substring(startPos);
            line.replace("\r", "");
            line.trim();
            if (line.length() > 0) {
              lines.add(line);
            }
          }
        }
      } else {
        response["success"] = false;
        response["message"] = "Missing command parameter";
      }
    } else {
      response["success"] = false;
      response["message"] = "Invalid request format";
    }
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  
  // Get status
  server.on("/api/status", HTTP_GET, []() {
    DynamicJsonDocument response(1024);
    
    response["success"] = true;
    response["connected"] = plc.isConnected();
    response["last_communication"] = lastPlcCommunication;
    
    if (plc.isConnected()) {
      // Get module status from PLC
      String moduleData = plc.sendCommand("MODULES", 3000);
      if (!moduleData.startsWith("ERROR")) {
        // Parse and include module data
        JsonArray modules = response.createNestedArray("modules");
        // TODO: Parse moduleData and populate modules array
      }
    }
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  // Get system information
  server.on("/api/info", HTTP_GET, []() {
    DynamicJsonDocument response(1024);
    
    response["success"] = true;
    
    // ESP32 information
    JsonObject esp32Info = response.createNestedObject("esp32_info");
    esp32Info["free_heap"] = ESP.getFreeHeap();
    esp32Info["uptime"] = millis() / 1000; // uptime in seconds
    esp32Info["wifi_status"] = WiFi.status() == WL_CONNECTED ? "connected" : "disconnected";
    esp32Info["ip_address"] = WiFi.localIP().toString();
    esp32Info["mac_address"] = WiFi.macAddress();
    esp32Info["rssi"] = WiFi.RSSI();
    esp32Info["ssid"] = WiFi.SSID();
    
    // PLC information
    JsonObject plcInfo = response.createNestedObject("plc_info");
    plcInfo["connected"] = plc.isConnected();
    plcInfo["uart_baud"] = PLC_BAUD_RATE;
    plcInfo["last_communication"] = lastPlcCommunication;
    
    if (plc.isConnected()) {
      // Try to get PLC version/model info
      String versionInfo = plc.sendCommand("*idn?", 1000);
      if (!versionInfo.startsWith("ERROR")) {
        plcInfo["version"] = versionInfo;
      }
    }
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  // File upload endpoint
  server.on("/api/upload", HTTP_POST, []() {
    DynamicJsonDocument response(512);
    response["success"] = true;
    response["message"] = "File uploaded successfully";
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  }, handleFileUpload);
  
  // Get WiFi configuration
  server.on("/api/wifi/config", HTTP_GET, []() {
    DynamicJsonDocument response(1024);
    
    response["success"] = true;
    response["ap_enabled"] = wifi_ap_enabled;
    response["sta_enabled"] = wifi_sta_enabled;
    response["ap_ssid"] = ap_ssid;
    response["sta_ssid"] = sta_ssid;
    
    // Don't send passwords for security, just indicate if they're set
    response["ap_password_set"] = ap_password.length() > 0;
    response["sta_password_set"] = sta_password.length() > 0;
    
    // Current status
    response["wifi_mode"] = WiFi.getMode();
    response["ap_ip"] = WiFi.softAPIP().toString();
    response["sta_ip"] = WiFi.localIP().toString();
    response["sta_connected"] = WiFi.status() == WL_CONNECTED;
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  // Update WiFi configuration
  server.on("/api/wifi/config", HTTP_POST, []() {
    DynamicJsonDocument request(1024);
    DynamicJsonDocument response(512);
    
    if (server.hasArg("plain")) {
      DeserializationError error = deserializeJson(request, server.arg("plain"));
      
      if (error) {
        response["success"] = false;
        response["message"] = "Invalid JSON: " + String(error.c_str());
      } else {
        // Update AP mode settings
        if (request.containsKey("ap_enabled")) {
          wifi_ap_enabled = request["ap_enabled"];
        }
        if (request.containsKey("ap_password") && request["ap_password"].as<String>().length() >= 8) {
          ap_password = request["ap_password"].as<String>();
        }
        
        // Update Station mode settings
        if (request.containsKey("sta_enabled")) {
          wifi_sta_enabled = request["sta_enabled"];
          Serial.print("Setting wifi_sta_enabled to: ");
          Serial.println(wifi_sta_enabled);
        }
        if (request.containsKey("sta_ssid")) {
          // Try different approaches to get the string
          const char* ssidPtr = request["sta_ssid"];
          String newStaSsid;
          if (ssidPtr) {
            newStaSsid = String(ssidPtr);
          } else {
            newStaSsid = request["sta_ssid"].as<String>();
          }
          
          Serial.print("ssidPtr: ");
          Serial.println(ssidPtr ? ssidPtr : "NULL");
          Serial.print("Raw sta_ssid from JSON: '");
          Serial.print(newStaSsid);
          Serial.println("'");
          Serial.print("newStaSsid.length(): ");
          Serial.println(newStaSsid.length());
          
          // Validate SSID - ensure it's not corrupted or invalid
          int nullIndex = newStaSsid.indexOf('\0');
          Serial.print("indexOf('\\0'): ");
          Serial.println(nullIndex);
          Serial.print("nullIndex == length(): ");
          Serial.println(nullIndex == newStaSsid.length() ? "true" : "false");
          
          if (newStaSsid.length() > 0 && newStaSsid.length() <= 32 && 
              nullIndex == newStaSsid.length()) {
            sta_ssid = newStaSsid;
            Serial.print("After assignment, sta_ssid: '");
            Serial.print(sta_ssid);
            Serial.println("'");
            Serial.print("sta_ssid.length(): ");
            Serial.println(sta_ssid.length());
            Serial.print("sta_ssid.c_str(): '");
            Serial.print(sta_ssid.c_str());
            Serial.println("'");
          } else {
            Serial.println("SSID validation failed");
            Serial.print("length() > 0: ");
            Serial.println(newStaSsid.length() > 0 ? "true" : "false");
            Serial.print("length() <= 32: ");
            Serial.println(newStaSsid.length() <= 32 ? "true" : "false");
            Serial.print("nullIndex == length(): ");
            Serial.println(nullIndex == newStaSsid.length() ? "true" : "false");
          }
        }
        if (request.containsKey("sta_password")) {
          sta_password = request["sta_password"].as<String>();
          Serial.print("Set sta_password length to: ");
          Serial.println(sta_password.length());
        }
        
        // Save configuration
        saveWiFiConfig();
        
        response["success"] = true;
        response["message"] = "WiFi configuration updated. Restart required to apply changes.";
        response["restart_required"] = true;
      }
    } else {
      response["success"] = false;
      response["message"] = "Invalid request format - no body";
    }
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  // Reset WiFi configuration to defaults
  server.on("/api/wifi/reset", HTTP_POST, []() {
    resetWiFiConfig();
    
    DynamicJsonDocument response(512);
    response["success"] = true;
    response["message"] = "Access Point configuration reset to defaults. Station settings preserved. Restart required.";
    response["restart_required"] = true;
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
  
  // Restart ESP32
  server.on("/api/restart", HTTP_POST, []() {
    DynamicJsonDocument response(256);
    response["success"] = true;
    response["message"] = "Restarting ESP32...";
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
    
    delay(1000);
    ESP.restart();
  });
  
  // Reconnect to WiFi
  server.on("/api/wifi/reconnect", HTTP_POST, []() {
    DynamicJsonDocument response(512);
    
    bool success = reconnectWiFi();
    response["success"] = success;
    
    if (success) {
      // Wait up to 5 seconds for IP address to be assigned
      int ipWaitCount = 0;
      while (WiFi.localIP().toString() == "0.0.0.0" && ipWaitCount < 50) {
        delay(100);
        ipWaitCount++;
      }
      
      response["message"] = "WiFi reconnected successfully";
      response["ip_address"] = WiFi.localIP().toString();
      response["rssi"] = WiFi.RSSI();
    } else {
      response["message"] = "WiFi reconnection failed";
      response["status_code"] = WiFi.status();
    }
    
    String responseStr;
    serializeJson(response, responseStr);
    server.send(200, "application/json", responseStr);
  });
}

void handleFileUpload() {
  HTTPUpload& upload = server.upload();
  
  if (upload.status == UPLOAD_FILE_START) {
    Serial.printf("Upload Start: %s\n", upload.filename.c_str());
    
    if (upload.filename.endsWith(".txt") || upload.filename.endsWith(".csv")) {
      // Open file for writing
      File file = LittleFS.open("/channelList.txt", "w");
      if (!file) {
        // Serial.println("Failed to open file for upload");
        return;
      }
      file.close();
    }
  } else if (upload.status == UPLOAD_FILE_WRITE) {
    // Write uploaded data to file
    File file = LittleFS.open("/channelList.txt", "a");
    if (file) {
      file.write(upload.buf, upload.currentSize);
      file.close();
    }
  } else if (upload.status == UPLOAD_FILE_END) {
    // Serial.printf("Upload End: %s, Size: %u\n", upload.filename.c_str(), upload.totalSize);
  }
}

void loop() {
  server.handleClient();
  ArduinoOTA.handle();
  
  // WiFi auto-reconnect monitoring (non-blocking)
  // Only attempt reconnect if STA is enabled AND has a valid SSID configured
  if (wifi_sta_enabled && sta_ssid.length() > 0 && millis() - lastWiFiCheck > WIFI_CHECK_INTERVAL) {
    lastWiFiCheck = millis();
    
    if (WiFi.status() != WL_CONNECTED) {
      // WiFi disconnected - try to reconnect if enough time has passed
      if (millis() - lastWiFiReconnect > WIFI_RECONNECT_INTERVAL) {
        lastWiFiReconnect = millis();
        Serial.println("WiFi disconnected. Attempting reconnect to: " + sta_ssid);
        reconnectWiFi();
      }
    }
  }
  
  // PLC heartbeat and monitoring
  // plc.heartbeat();
  
  // Status LED indication
  if (plc.isConnected()) {
    digitalWrite(LED_RED, HIGH);
    // Slow blink when connected
    if (millis() % 2000 < 1000) {
      digitalWrite(LED_GREEN, HIGH);
    } else {
      digitalWrite(LED_GREEN, LOW);
    }
  } else {
    digitalWrite(LED_GREEN, HIGH);
    // Fast blink when disconnected
    if (millis() % 500 < 250) {
      digitalWrite(LED_RED, HIGH);
    } else {
      digitalWrite(LED_RED, LOW);
    }
  }
  
  delay(10);
}

// Utility functions
void printSystemInfo() {
  // Serial.println("=== ESP32 PLC Controller System Info ===");
  // Serial.println("Free Heap: " + String(ESP.getFreeHeap()));
  // Serial.println("Uptime: " + String(millis() / 1000) + " seconds");
  // Serial.println("WiFi Status: " + String(WiFi.status()));
  // Serial.println("PLC Connected: " + String(plc.isConnected()));
  // Serial.println("=========================================");
}