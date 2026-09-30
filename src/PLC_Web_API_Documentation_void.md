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

If needed, the firmware also answers UDP discovery on port `30718` with a broadcast request (`00 00 00 F6`).

## 2) Important API endpoints

### Status
```bash
curl http://<PLC_IP>/api/status
```
Response key fields:
- `success`
- `connected`
- `last_communication`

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