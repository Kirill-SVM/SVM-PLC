# Upload Skill: Channel List File Format

## Purpose

This upload flow replaces the PLC's runtime channel map file at `/channelList.txt` on the ESP32 filesystem.

The browser uploads a CSV/TXT file to:

```http
POST /api/upload
```

The ESP32 accepts the file only if the uploaded filename ends with `.txt` or `.csv`, then writes the data into `/channelList.txt` and reloads the parsed channel table.

## API usage

### Browser upload

```javascript
const formData = new FormData();
formData.append('file', file, file.name);

const response = await fetch('/api/upload', {
  method: 'POST',
  body: formData
});
```

### Curl upload

```bash
curl -F "file=@channelList.csv" http://<PLC_IP>/api/upload
```

### Expected JSON response

```json
{
  "success": true,
  "message": "File uploaded successfully"
}
```

## File format

The uploaded file is parsed as CSV-like text with a header row.

Required columns:
- `Module`
- `Channel`

Optional columns:
- `Type`
- `Name`
- `Unit`
- `Offset`
- `Scale`

The parser is permissive about case and whitespace, but the file must contain a valid header row with at least `Module` and `Channel`.

## Example valid file

```csv
Module,Channel,Type,Name,Unit,Offset,Scale
1,1,AI,AI1,V,0,1
1,2,AI,AI2,V,0,1
2,1,DI,DI1,BOOL,0,1
8,3,DO,DO3,BOOL,0,1
```

## Notes about parsing

The firmware does the following:

- reads the first line as the CSV header
- lowercases and trims header names
- looks for `module` and `channel` columns
- ignores rows where the module/channel values are invalid
- accepts extra fields if present
- stores the valid entries in the runtime channel map

If the file is missing or invalid, the upload may still complete, but the PLC will not mark the channel list as loaded.

## Status endpoint

```bash
curl http://<PLC_IP>/api/channel-list/status
```

Example response:

```json
{
  "success": true,
  "loaded": true,
  "entries": 18,
  "file_exists": true
}
```

## Rules for valid channel-list files

- first row must be a header
- `Module` and `Channel` are mandatory
- values must be parseable integers
- CSV can use `.csv` or `.txt`
- file is stored as `/channelList.txt` on the device
- after upload, the firmware immediately reloads it

## Minimal example

```csv
Module,Channel,Name
0,1,DI1
0,2,DI2
8,3,DO3
```

This is enough to create a valid channel list for the device, even without extra metadata columns.
