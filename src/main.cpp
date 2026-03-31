#include <WiFi.h>
#include <WebServer.h>
#include "FS.h"
#include "LittleFS.h"
#include <ArduinoJson.h>
#include <time.h>
#include <ArduinoOTA.h>

// WiFi Configuration
const char* ap_ssid = "PLC-Control";
const char* ap_password = "plc123456";

// Optional: Station mode WiFi credentials
const char* sta_ssid = "";
const char* sta_password = "";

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
    
    // Determine if this is a multi-line command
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
  //Serial.begin(115200);
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
  digitalWrite(LED_RED, HIGH);
  digitalWrite(LED_GREEN, HIGH);
  digitalWrite(LED_BLUE, HIGH);
  
  // Initialize LittleFS
  if (!LittleFS.begin(true)) {
    // Serial.println("LittleFS initialization failed");
    return;
  }
  
  // Initialize PLC communication
  plc.initializeSerial();
  
  // Setup WiFi
  setupWiFi();
  
  // Setup OTA updates
  setupOTA();
  
  // Setup NTP for time synchronization
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  
  // Setup web server routes
  setupWebServer();
  
  server.begin();
  delay(3000);
  // Serial.println("ESP32 PLC Control Server started");
  // Serial.println("Access Point: " + String(ap_ssid));
  // Serial.println("IP Address: " + WiFi.localIP().toString());
}

void setupWiFi() {
  // Try to connect to existing WiFi first
  WiFi.mode(WIFI_AP_STA);
  
  if (strlen(sta_ssid) > 0) {
    WiFi.begin(sta_ssid, sta_password);
    // Serial.println("Connecting to WiFi...");
    
    int attempts = 0;
    while (WiFi.status() != WL_CONNECTED && attempts < 20) {
      delay(500);
      // Serial.print(".");
      attempts++;
    }
    
    if (WiFi.status() == WL_CONNECTED) {
      // Serial.println("\nWiFi connected!");
      // Serial.println("IP address: " + WiFi.localIP().toString());
    } else {
      // Serial.println("\nWiFi connection failed, using AP mode only");
    }
  }
  
  // Create Access Point
  WiFi.softAP(ap_ssid, ap_password);
  // Serial.println("Access Point created: " + String(ap_ssid));
  // Serial.println("AP IP address: " + WiFi.softAPIP().toString());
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
  
  
  // API Endpoints
  setupAPIEndpoints();
  
  // Handle 404 - try to serve from LittleFS first
  server.onNotFound([]() {
    String path = server.uri();
    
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
    
    // File not found
    server.send(404, "text/plain", "Not found: " + path);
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
    DynamicJsonDocument response(1024);
    
    if (server.hasArg("plain")) {
      deserializeJson(request, server.arg("plain"));
      
      if (request.containsKey("command")) {
        String command = request["command"];
        
        // Use longer timeout for multi-line commands
        String cmdUpper = command;
        cmdUpper.toUpperCase();
        cmdUpper.trim();
        int timeout = (cmdUpper == "LIST" || cmdUpper == "?") ? 2000 : COMMAND_TIMEOUT;
        
        String plcResponse = plc.sendCommand(command, timeout);
        
        response["success"] = !plcResponse.startsWith("ERROR");
        response["message"] = plcResponse.startsWith("ERROR") ? "Command failed" : "Command sent successfully";
        response["response"] = plcResponse;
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