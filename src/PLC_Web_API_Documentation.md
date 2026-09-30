# SVM-PLC API quick reference for AI use

Base URL:
- `http://<PLC_IP>`
- `http://SVM-PLC.local`

## 1) Find PLC on network

Use these in order:

```bash
# 1. Simple hostname lookup
ping SVM-PLC.local

# 2. Read network info from the PLC itself
curl http://SVM-PLC.local/api/info
# or
curl http://<PLC_IP>/api/info
```

Fallback LAN discovery:

```bash
# Windows
arp -a
Get-NetNeighbor | Format-Table -AutoSize

# Linux/macOS
arp -a
```

If needed, the firmware also responds to UDP discovery on port `30718` with a broadcast request (`00 00 00 F6`).

### UDP discovery response

The PLC answers discovery packets with a UDP reply whose header starts with `00 00 00 F8` and then continues with the device identification payload.

Example:

```text
request:  00 00 00 F6
reply:    00 00 00 F8 SVM PLC Virtual Simulator v1.0 S/N:12345
```

This is a lightweight network-discovery mechanism used to find the PLC on the LAN without needing a prior HTTP request.

## 2) Important API endpoints

### Status
```bash
curl http://<PLC_IP>/api/status
```
Response key fields:
- `success`
- `connected`
- `last_communication`

### Module list (LIST command)
```bash
curl http://<PLC_IP>/api/list
```
Returns a plain JSON array of module names:

```json
["Controller","AI4_0-10V HD","AI4_0-10V HD","AI8_0-20MA","AI4_PT100","MI8-CT_SEC","MI8-SER_LMG"]
```

This exposes the same module inventory returned by the PLC `LIST` command in a simple, machine-friendly form.

### Generic PLC command endpoint
```bash
curl "http://<PLC_IP>/api/command?command=LIST"
curl -X POST http://<PLC_IP>/api/command -H "Content-Type: text/plain" --data "?"
curl -X POST http://<PLC_IP>/api/command -H "Content-Type: application/json" -d '{"command":"LIST"}'
```

This endpoint sends a raw PLC command and returns the PLC response as JSON. It is useful for commands such as `LIST`, `?`, `*IDN?`, `GET`, or `SET` when you want the exact protocol payload without building a custom serial client.

Response fields:
- `success`
- `message`
- `response`
- `simulated` (if simulator mode is active)
- `lines` for multi-line results such as `LIST` or `?`

Example response:
```json
{
  "success": true,
  "message": "Command sent successfully",
  "response": "ID Module\n<===========\n0 Controller\n1 DI8\n>",
  "lines": [
    "ID Module",
    "<===========",
    "0 Controller",
    "1 DI8",
    ">"
  ]
}
```

### Raw PLC data
```bash
curl http://<PLC_IP>/api/plc/data
```
Returns:
- `raw`: raw PLC response string exactly as returned by the PLC
- `lines`: the same response split into individual lines

This is the low-level PLC payload before parsing. It usually contains a timestamp/header line followed by one line per module, with tab-separated values for each channel. Each line represents a module with up to 8 values each. Values can be float or integer.

Example response for a system with 7 PT100 modules:
```json
{
  "success": true,
  "connected": true,
  "last_communication": 11517583,
  "message": "PLC data retrieved successfully",
  "raw": "\u003C == 01-01-01 03:11:55\r\n0\t0\t0\t0\t0\t0\t0\t1\r\n99.89\t848.31\t848.31\t848.31\r\n848.31\t848.31\t848.31\t848.31\r\n848.31\t848.31\t848.31\t848.31\r\n848.31\t848.31\t848.31\t848.31\r\n848.31\t848.31\t848.31\t848.31\r\n848.31\t848.31\t848.31\t848.31\r\n848.31\t848.31\t848.31\t848.31\r\n\u003E",
  "lines": [
    "\u003C == 01-01-01 03:11:55",
    "0\t0\t0\t0\t0\t0\t0\t1",
    "99.89\t848.31\t848.31\t848.31",
    "848.31\t848.31\t848.31\t848.31",
    "848.31\t848.31\t848.31\t848.31",
    "848.31\t848.31\t848.31\t848.31",
    "848.31\t848.31\t848.31\t848.31",
    "848.31\t848.31\t848.31\t848.31",
    "848.31\t848.31\t848.31\t848.31",
    "\u003E"
  ]
}
```

Interpretation:
- first line = timestamp or header
- next lines = one module per line
- values are separated by tabs (`\t`) meaning one channel value each

Use this for fast data access. For app/AI usage, prefer `/api/data` because it is already parsed into structured module and channel data.

### Parsed PLC data (preferred)
```bash
curl http://<PLC_IP>/api/data
```
Returns structured data:
```json
{
  "success": true,
  "connected": true,
  "timestamp": "...",
  "modules": [
    {
      "moduleNo": 0,
      "name": "DI8",
      "channels": [
        { "channelNo": 1, "value": "0", "type": "DI", "name": "DI1" }
      ]
    }
  ]
}
```

This is the best endpoint for AI/automation because it gives per-module, per-channel values.

### Set PLC output value
Use GET query parameters:

```bash
curl "http://<PLC_IP>/api/set?module=8&channel=3&value=1"
curl "http://<PLC_IP>/api/set?module=8&channel=3&value=0"
curl "http://<PLC_IP>/api/set?module=9&channel=2&value=5.5"
```

Response includes:
- `success`
- `message`
- `command`
- `moduleNo`
- `channel`
- `value`
- `response`

## Minimal AI usage pattern

```bash
# discover the PLC
curl http://SVM-PLC.local/api/info

# read module inventory
curl http://SVM-PLC.local/api/list

# read live data
curl http://SVM-PLC.local/api/data

# read raw PLC response
curl http://SVM-PLC.local/api/plc/data

# read connection status
curl http://SVM-PLC.local/api/status

# set output channel value
curl "http://SVM-PLC.local/api/set?module=8&channel=3&value=1"
```

Use `/api/data` for readable structured values and `/api/set` for writes. Use `/api/status` to confirm connectivity before acting.