# ESP32 PLC Control REST API Documentation

## Overview
The ESP32 serves as a web server hosting the PLC control HTML interface and provides REST API endpoints for PLC communication via UART.

## Base URL
- **Local Access**: `http://192.168.4.1` (ESP32 AP mode)
- **Network Access**: `http://192.168.12.123` (Station mode - example)

Replace `192.168.12.123` with your ESP32's actual IP address.

## Quick Test Examples

### Using curl (Linux/macOS/Windows Git Bash)
```bash
# Test connection
curl http://192.168.12.123/

# Connect to PLC
curl -X POST http://192.168.12.123/api/connect -H "Content-Type: application/json" -d "{}"

# Send LIST command
curl -X POST http://192.168.12.123/api/command -H "Content-Type: application/json" -d '{"command":"list"}'
```

### Using PowerShell (Windows)
```powershell
# Test connection
Invoke-RestMethod -Uri "http://192.168.12.123/"

# Connect to PLC
Invoke-RestMethod -Uri "http://192.168.12.123/api/connect" -Method POST -ContentType "application/json" -Body "{}"

# Send LIST command
Invoke-RestMethod -Uri "http://192.168.12.123/api/command" -Method POST -ContentType "application/json" -Body '{"command":"list"}'

# Read digital input (module 4, channel 1)
Invoke-RestMethod -Uri "http://192.168.12.123/api/command" -Method POST -ContentType "application/json" -Body '{"command":"4.1"}'

# Set digital output ON (module 8, channel 3)
Invoke-RestMethod -Uri "http://192.168.12.123/api/command" -Method POST -ContentType "application/json" -Body '{"command":"8.3=1"}'
```

## Endpoints

### 1. Main Interface
```
GET /
Content-Type: text/html
Description: Serves the main PLC control HTML interface
```

**curl Example:**
```bash
curl http://192.168.12.123/
```

### 2. Static Files
```
GET /channelList.txt
Content-Type: text/plain
Description: Serves the channel list configuration file
```

**curl Example:**
```bash
curl http://192.168.12.123/channelList.txt
```

### 3. PLC Connection Management

#### Connect to PLC
```
POST /api/connect
Content-Type: application/json
Request Body: {}
Response: {
  "success": boolean,
  "message": string,
  "plc_info": string (optional)
}
Description: Establishes UART connection to PLC
```

**curl Example:**
```bash
curl -X POST http://192.168.12.123/api/connect \
  -H "Content-Type: application/json" \
  -d "{}"
```

#### Disconnect from PLC
```
POST /api/disconnect
Content-Type: application/json
Request Body: {}
Response: {
  "success": boolean,
  "message": string
}
Description: Closes UART connection to PLC
```

**curl Example:**
```bash
curl -X POST http://192.168.12.123/api/disconnect \
  -H "Content-Type: application/json" \
  -d "{}"
```

### 4. PLC Command Interface

#### Send Generic Command
```
POST /api/command
Content-Type: application/json
Request Body: {
  "command": string
}
Response: {
  "success": boolean,
  "message": string,
  "response": string (PLC response data)
}
Description: Sends any command to PLC via UART
```

**curl Examples:**
```bash
# Send LIST command to get all modules
curl -X POST http://192.168.12.123/api/command \
  -H "Content-Type: application/json" \
  -d '{"command":"list"}'

# Read digital input module 4, channel 1
curl -X POST http://192.168.12.123/api/command \
  -H "Content-Type: application/json" \
  -d '{"command":"G 4 1"}'

# Set digital output module 8, channel 3 ON
curl -X POST http://192.168.12.123/api/command \
  -H "Content-Type: application/json" \
  -d '{"command":"S 8 3 1"}'

# Set digital output module 8, channel 3 OFF
curl -X POST http://192.168.12.123/api/command \
  -H "Content-Type: application/json" \
  -d '{"command":"S 8 3 0"}'
```

### 5. PLC Status and Monitoring

#### Get PLC Status
```
GET /api/status
Content-Type: application/json
Response: {
  "success": boolean,
  "connected": boolean,
  "last_communication": timestamp,
  "modules": [
    {
      "id": number,
      "type": string,
      "status": string,
      "inputs": [],
      "outputs": []
    }
  ]
}
Description: Returns current PLC connection status and module data
```

**curl Example:**
```bash
curl http://192.168.12.123/api/status
```

#### Get System Information
```
GET /api/info
Content-Type: application/json
Response: {
  "success": boolean,
  "esp32_info": {
    "free_heap": number,
    "uptime": number,
    "wifi_status": string,
    "ip_address": string
  },
  "plc_info": {
    "connected": boolean,
    "model": string,
    "firmware": string
  }
}
Description: Returns ESP32 and PLC system information
```

**curl Example:**
```bash
curl http://192.168.12.123/api/info
```

### 6. Configuration Management

#### Upload Channel List
```
POST /api/upload
Content-Type: multipart/form-data
Request Body: FormData with 'channelList' file
Response: {
  "success": boolean,
  "message": string,
  "channels_loaded": number
}
Description: Uploads and processes new channel list file
```

**curl Example:**
```bash
curl -X POST http://192.168.12.123/api/upload \
  -F "channelList=@channelList.txt"
```

#### Get Current Configuration
```
GET /api/config
Content-Type: application/json
Response: {
  "success": boolean,
  "channels": [
    {
      "module": string,
      "channel": string,
      "type": string,
      "description": string
    }
  ]
}
Description: Returns current channel configuration
```

**curl Example:**
```bash
curl http://192.168.12.123/api/config
```

### 7. Direct PLC Actions

#### Blink LED
```
POST /api/actions/blink
Content-Type: application/json
Request Body: {}
Response: {
  "success": boolean,
  "message": string
}
Description: Commands PLC to blink LED1
```

**curl Example:**
```bash
curl -X POST http://192.168.12.123/api/actions/blink \
  -H "Content-Type: application/json" \
  -d "{}"
```

#### Beep
```
POST /api/actions/beep
Content-Type: application/json
Request Body: {}
Response: {
  "success": boolean,
  "message": string
}
Description: Commands PLC to beep 3 times
```

**curl Example:**
```bash
curl -X POST http://192.168.12.123/api/actions/beep \
  -H "Content-Type: application/json" \
  -d "{}"
```

#### Set Digital Output
```
POST /api/actions/digital_output
Content-Type: application/json
Request Body: {
  "module": number,
  "channel": number,
  "value": boolean
}
Response: {
  "success": boolean,
  "message": string
}
Description: Sets a digital output on/off
```

**curl Examples:**
```bash
# Turn ON digital output (module 8, channel 3)
curl -X POST http://192.168.12.123/api/actions/digital_output \
  -H "Content-Type: application/json" \
  -d '{"module":8,"channel":3,"value":true}'

# Turn OFF digital output (module 8, channel 3)
curl -X POST http://192.168.12.123/api/actions/digital_output \
  -H "Content-Type: application/json" \
  -d '{"module":8,"channel":3,"value":false}'
```

#### Set Analog Output
```
POST /api/actions/analog_output
Content-Type: application/json
Request Body: {
  "module": number,
  "channel": number,
  "value": number
}
Response: {
  "success": boolean,
  "message": string
}
Description: Sets an analog output value
```

**curl Example:**
```bash
# Set analog output to 5.5V (module 9, channel 2)
curl -X POST http://192.168.12.123/api/actions/analog_output \
  -H "Content-Type: application/json" \
  -d '{"module":9,"channel":2,"value":5.5}'
```

## Error Responses
All endpoints return consistent error format:
```json
{
  "success": false,
  "error": "error_code",
  "message": "Human readable error message"
}
```

## Common Error Codes
- `plc_not_connected`: PLC UART connection not established
- `command_timeout`: PLC didn't respond within timeout period
- `invalid_request`: Malformed request data
- `uart_error`: Hardware UART communication error
- `file_error`: File upload/processing error

## WebSocket (Optional Enhancement)
```
WS /ws
Description: Real-time bidirectional communication for live updates
Messages: JSON format matching REST API responses
```

## Rate Limiting
- **Command endpoints**: Max 10 requests/second
- **Status polling**: Max 5 requests/second
- **File uploads**: Max 1 request/10 seconds

## CORS Headers
```
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, OPTIONS
Access-Control-Allow-Headers: Content-Type
```