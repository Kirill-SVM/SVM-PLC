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

### Partition layout

`GET /api/partitions` returns `success` and `partitions`, with `ota_0`, `ota_1` and `filesystem` entries containing `offset` and `size` in bytes. An entry is `null` if that partition is absent. This reports the running device's actual table, not the layout expected by an arbitrary firmware image. Older firmware does not expose this endpoint.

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
- `sequence`: counter of the background poll, +1 for every new PLC reading
- `age_ms`: age of the delivered reading in ms (-1 = no reading yet)

The data come from a background task that polls the PLC (`?`) at a fixed period (default 95 ms, see `/api/plc/timing`), so the request itself never waits for the UART.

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

### Machine valve (Controller DO5)
```bash
curl "http://<PLC_IP>/api/machine/valve"
curl "http://<PLC_IP>/api/machine/valve?mode=manual&open=1"
curl "http://<PLC_IP>/api/machine/valve?mode=auto"
```

Returns the valve controller status; optional `mode=auto|manual` and `open=0|1` change it first. `open` is only accepted in manual mode. Invalid input returns `success: false` with `message`.

AUTO opens the valve above 200 Pa and closes it below 100 Pa. A missing `AI2_P` module or a non-numeric/non-finite P1 value for 3 consecutive polls is a fault and opens the valve (a single bad poll holds the current state). In manual mode, more than 500 Pa forces the valve open and switches back to auto.

Response includes:
- `success`, `message` (on error)
- `mode` (`auto` or `manual`)
- `valve_open` (desired state)
- `valve_output` (DO5 readback, `null` if unknown or stale)
- `pressure_pa` (`null` if unknown or stale), `pressure_ok`
- `fault`
- `fresh` (PLC connected and polled within the last 2 s; when false, `pressure_*` and `valve_output` are not reported)

A request is validated completely before anything is applied. Closing the valve manually while a fault is active is stored but returns `success: true` with message `Sensor fault: valve held open`.

### Upload channel list file
```bash
curl -F "file=@channelList.csv" http://<PLC_IP>/api/upload
```

This uploads a CSV/TXT channel definition file and replaces `/channelList.txt` on the ESP32 filesystem. The file is parsed immediately; valid entries are loaded into the runtime channel table.

Required columns:
- `Module`
- `Channel`

Optional columns:
- `Type`
- `Name`
- `Unit`
- `Offset`
- `Scale`

Example file:

```csv
Module,Channel,Type,Name,Unit,Offset,Scale
1,1,AI,AI1,V,0,1
1,2,AI,AI2,V,0,1
2,1,DI,DI1,BOOL,0,1
8,3,DO,DO3,BOOL,0,1
```

Status check:

```bash
curl http://<PLC_IP>/api/channel-list/status
```

Returns:
```json
{
  "success": true,
  "loaded": true,
  "entries": 18,
  "file_exists": true
}
```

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

## HTTP keep-alive (persistent connections)

The web server keeps TCP connections open (HTTP/1.1 keep-alive):
- Responses carry `Connection: keep-alive` and `Keep-Alive: timeout=30`.
- Idle connections are closed after 30 s; up to 6 connections are held at once (least recently used idle one is closed when a 7th arrives).
- Send `Connection: close` to get the old behaviour for a single request.
- File/firmware uploads (multipart) and `/api/restart` always close the connection.

Reuse the connection from clients, e.g. in Python:

```python
import requests
s = requests.Session()          # keeps the TCP connection open
for _ in range(100):
    r = s.get("http://<PLC_IP>/api/plc/data", timeout=5)
```

## Poll timing and rate test

```bash
curl http://<PLC_IP>/api/plc/timing                    # statistics + settings
curl "http://<PLC_IP>/api/plc/timing?test=50"          # rate test: 50 '?' queries, 5 ms apart
curl "http://<PLC_IP>/api/plc/timing?test=50&gap_ms=20" # same with 20 ms pause between the queries
curl "http://<PLC_IP>/api/plc/timing?interval_ms=100"  # set the poll period (saved, 0 = as fast as possible)
curl "http://<PLC_IP>/api/plc/timing?reset=1"          # reset the statistics
```

How the background poll works:
- Modules do not change while the PLC is powered (no hot swap), so `LIST` is read once after each (re)connect to the PLC. Every poll cycle only sends `?`.
- A `LIST`/`?` reply ends as soon as the `>` prompt line arrives. If no prompt comes, the reply ends after `idle_ms` (default 50) of UART silence.
- `?` is sent every `interval_ms` (fixed schedule). If one query takes longer than the period, the next one follows after a 5 ms pause (`min_gap_ms`) so that `/api/set` and `/api/command` still get the UART.

Settings (query parameters, stored in flash, namespace `plc`):
- `interval_ms` 0..10000: poll period, default 95
- `idle_ms` 5..500: fallback end of a reply without prompt, default 50

`poll` object (since boot or the last reset / settings change):
- `polls`, `errors`, `lists`: counts
- `modules` (from LIST), `value_lines` (lines in the last `?` reply), `bytes` (length of the last reply)
- `uart_ms`: pure transfer time of `bytes` at the UART baud rate (lower limit for a query)
- `query_last_ms` / `query_min_ms` / `query_avg_ms` / `query_max_ms`: duration of one `?` query (send until prompt)
- `list_last_ms`: duration of the last LIST
- `update_last_ms` / `update_min_ms` / `update_avg_ms` / `update_max_ms` / `update_hz`: real interval between two new readings (`sequence` steps)
- `prompt_ends` / `idle_ends`: how the replies were ended (idle ends cost `idle_ms` each)
- `first_byte_avg_ms` / `first_byte_max_ms`: command sent until the first reply byte (reaction time of the PLC)
- `transfer_avg_ms` / `transfer_max_ms`: first byte until the end of the reply

`test=N` (1..100) runs N `?` queries with a pause of `gap_ms` (default 5, 1..1000) and adds a `test` object:
- `query_min_ms` / `query_avg_ms` / `query_max_ms`, `first_byte_*`, `transfer_*`, `modules`, `value_lines`, `bytes`, `uart_ms`, `prompt_ends`
- `max_rate_hz`: achievable poll rate (average query + `gap_ms`)
- `idle_sample`: the first reply that ended without `>` prompt (for diagnosis)
- `recommended_interval_ms`: period that also covers the slowest query, rounded up to 10 ms

The query time grows with the number of modules (more bytes at 115200 baud, about 0.087 ms per character, plus the PLC's own processing time). Run the test with each hardware set-up and set `interval_ms` to the recommended value or higher. The test blocks the web server for N x query time; stop other clients (TestBench, browser) first.

Example:

```json
{"success":true,"connected":true,
 "settings":{"interval_ms":100,"idle_ms":50,"min_gap_ms":5,"uart_baud":115200},
 "poll":{"polls":1200,"errors":0,"modules":8,"value_lines":8,"bytes":310,"uart_ms":26,
         "query_avg_ms":38.5,"query_max_ms":44,"update_avg_ms":100.0,"update_hz":10.0,"prompt_ends":1200,"idle_ends":0},
 "test":{"queries":50,"ok":50,"query_avg_ms":38.2,"query_max_ms":43.9,"max_rate_hz":23.1,"recommended_interval_ms":50}}
```
(values are an illustration, not a measurement)

## Network without DHCP server (link-local fallback)

With DHCP enabled (default) the PLC waits 15 s after link up for a DHCP answer. Without answer it takes a link-local address `169.254.x.y / 255.255.0.0` (no gateway), like PCs (Windows APIPA), Lantronix XPort and LXI instruments do:

- The first candidate is derived from the MAC address, so every unit has its own, reproducible address.
- Before use, the address is checked with 3 ARP requests; if another device answers, the next candidate is taken.
- While in use, the ARP table is checked every 10 s; if another device with the same address appears, a new address is chosen.
- After the link goes down and up again (cable, switch), DHCP is tried again.
- A static address (`/api/lan/config`, `dhcp_enabled: false`) disables the fallback.

To reach the PLC, the PC must be in `169.254.0.0/16` too (Windows adapter set to "obtain an IP address automatically" without DHCP server gets such an address after about a minute), or a DHCP server must run (e.g. the one in SVM TestBench).

`/api/info` → `esp32_info.ip_mode` and `/api/lan/config` → `ip_mode`: `dhcp`, `static`, `link-local` or `waiting`; `/api/lan/config` → `current_ip`, `ethernet_initialized` and `link_up` report Ethernet initialization and physical link state; `esp32_info.link_local_conflicts`: number of address conflicts found. The WLAN Setup page shows these LAN details and has a refresh button.

## Versions

One version number for firmware and web interface, kept only in `version.txt` (project root). `scripts/version.py` (PlatformIO `extra_scripts`) passes it to the firmware (`FW_VERSION`) and writes `data/version.json` into the filesystem image.

- `/api/info` → `esp32_info.firmware_version`, `/api/status` → `firmware_version`
- `/api/info` → `esp32_info.firmware_confirmed`: `false` while a newly uploaded firmware runs on probation.
  It confirms itself when the network works (link + IP address for 20 s); a crash / reboot before that, or
  no IP address 120 s after link up, makes the bootloader start the previous firmware again (app rollback).
- `/version.json` → `{"version": "..."}` (version of the uploaded web interface)
- The web interface shows `WebPLC <web version> · FW <firmware version>`, in red if they differ (firmware and filesystem are uploaded separately).
