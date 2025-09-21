# ESP32 PLC Control REST API Documentation

## Overview
The ESP32 serves as a web server hosting the PLC control HTML interface and provides REST API endpoints for PLC communication via UART.

## Base URL
- **Local Access**: `http://192.168.4.1` (ESP32 AP mode)
- **Network Access**: `http://[ESP32_IP]` (Station mode)

## Endpoints

### 1. Main Interface
```
GET /
Content-Type: text/html
Description: Serves the main PLC control HTML interface
```

### 2. Static Files
```
GET /channelList.txt
Content-Type: text/plain
Description: Serves the channel list configuration file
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

#### Set PLC Clock
```
POST /api/setclock
Content-Type: application/json
Request Body: {}
Response: {
  "success": boolean,
  "message": string,
  "time_set": string,
  "date_set": string
}
Description: Automatically sets PLC clock to ESP32 system time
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