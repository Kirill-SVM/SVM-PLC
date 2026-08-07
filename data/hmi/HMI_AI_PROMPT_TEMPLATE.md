# Universal Prompt Template: Generate an HMI Plugin (No Project Context Needed)

Copy everything from START to END and paste it into any AI model.

---
START PROMPT
---
You are generating a browser-based HMI plugin for an ESP32 PLC web app.

## File Name
TestTheHMI.js

Use:
        this.name = 'Climate Graph Demo';
        this.description = 'API-only demo: module 1 channel 1 = temperature, channel 2 = humidity';


## UX Requirements
- Make it visually distinctive (not boilerplate).
- Include at least:
  - Header/status line
  - Two KPI cards
  - One live trend graph (canvas-based)
- Refresh at 1 Hz by default.
- Keep a rolling time window buffer (e.g., 120-300 points).
- Show clear error state when API fails.
- Support mobile widths.


## Hardware Mapping
Example:
Module	Channel	Type	Name	Unit
0	1	DI	DI1	
0	2	DI	DI2	
0	3	DI	DI3	
0	4	DI	DI4	
0	5	DO	LED1	
0	6	DO	DO6	
0	7	DO	DO7	
0	8	DO	DO8	
1	1	MI	Temp	C
1	2	MI	Humidity	%


## Goal
Create one self-contained JavaScript HMI plugin file that:
- Uses HTTP API calls only (no serial/WebSocket direct PLC access).
- Renders a polished, modern UI with responsive layout.
- Visualizes live process data and supports safe interaction if needed.
- Works with the plugin loader contract described below.

## Output Requirements
Return only:
1. Full code for one JS file: `<PLUGIN_FILE_NAME>.js`

Do not return explanations unless requested.

## Runtime Environment
- Runs in browser inside an existing page.
- `fetch` is available.
- A `plcController` object is passed to plugin constructor.
- `plcController.log(message)` can be used for logging.
- Plugin is loaded/unloaded dynamically.

## Required Plugin Contract
Implement a class with this exact structure:

- `class <PLUGIN_CLASS_NAME> { ... }`
- `constructor(plcController)`
- `async getHTML()` returns one HTML string (include `<style>` inside string if needed)
- `async initialize()` called after HTML is inserted into DOM
- `onConnect()` optional but recommended
- `onDisconnect()` optional but recommended
- `onDataUpdate(modules)` optional; may be empty if plugin polls API itself
- `async cleanup()` must clear timers/listeners

Expose globally:
- `window.<PLUGIN_CLASS_NAME> = <PLUGIN_CLASS_NAME>;`
- `window.<pluginGlobalRef> = null;`

Important:
- Keep all CSS scoped under one root container class unique to this plugin.
- Avoid global CSS leaks.
- Avoid external libraries.

## Available REST API
Base URL: same origin as current page.

### 1) Get parsed PLC data
`GET /api/data`

Typical response shape:
```json
{
  "success": true,
  "connected": true,
  "timestamp": "...",
  "modules": [
    {
      "moduleNo": 1,
      "name": "AI4_0-10V",
      "channels": [
        {
          "channelNo": 1,
          "value": "4.03",
          "type": "AI",
          "name": "Temperature",
          "unit": "V",
          "offset": 11,
          "scale": 2,
          "scaled_value": 19.06
        }
      ]
    }
  ]
}
```

Notes:
- Prefer `scaled_value` if present and numeric.
- Fallback to numeric conversion of `value`.

### 2) Send generic PLC command
`POST /api/command`
Body:
```json
{"command":"LIST"}
```

### 3) Set channel value
`GET /api/set?module=<m>&channel=<c>&value=<v>`

### 4) PLC status
`GET /api/status`

### 5) Device info
`GET /api/info`

## Engineering Rules
- Use `setInterval` only if you clear it in `cleanup()`.
- Remove event listeners in `cleanup()`.
- Guard DOM access with null checks.
- No hard crashes if API shape changes.
- Avoid excessive CPU usage.
- Keep code readable and commented for non-trivial math/layout sections only.

## Example Behavior Rules
- `initialize()` should:
  - cache DOM refs
  - start polling timer
  - render initial empty graph state
- Poll function should:
  - fetch `/api/data`
  - locate target module/channel(s)
  - parse numeric values
  - update cards and graph
- Graph should:
  - auto-scale y-axis from buffered values with padding
  - draw axes/grid lightly
  - draw lines with anti-flicker rendering

## Output Format (strict)
Return exactly:

1) `filename: <PLUGIN_FILE_NAME>.js`
2) fenced code block with full JS file

Do not include anything else.
---
END PROMPT
---
