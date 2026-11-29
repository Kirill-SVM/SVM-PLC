# Tools

## PLC Updater.pyw

Finds all SVM-PLCs on the network (UDP discovery, port 30718, on every network adapter), shows the
PLC identification, ESP firmware version, web interface version and MAC address of each unit, and
updates `firmware.bin` and/or `littlefs.bin` on all selected units.

- Start: double-click `PLC Updater.pyw` (Python 3.9+, standard library only).
- Files: *Browse...* or *Latest build (.pio)* (newest `.pio/build/*/firmware.bin` + `littlefs.bin`).
  The version inside each file is shown; swapped files (littlefs as firmware or vice versa) are rejected.
- The *Partitions* column shows the device's V1 or V2 layout when reported by `/api/partitions`.
  If the endpoint is absent, it shows **V1 (assumed)**: this is not a measurement of the actual
  table. Confirm the layout before updating an older device.
- *Select outdated* selects the units whose version differs from the files; click the *Update* column
  (or Space) to include / exclude single units; *Open* shows the web interface of a unit in the browser. Units in other subnets: enter their IPs under *add IP*.
- *Update selected*: firmware upload, filesystem upload, restart, wait until the unit answers again,
  wait until a new firmware has confirmed itself and check the reported versions. *in parallel*: number of
  units updated at the same time. *first one unit as test* (default): one unit is updated alone first; only
  if it comes back with the new versions, the others follow - a bad image cannot hit all units.

Protection against flashing something wrong:

- firmware.bin: complete ESP32 image check (segments, checksum, SHA-256 - truncated / damaged files are
  rejected), chip = ESP32, fits the target OTA slots, contains the SVM-PLC update endpoints
  (`/api/firmware/update`, `/api/filesystem/update`, `/api/restart`) so the unit stays updatable.
- littlefs.bin: LittleFS superblock, size = block size x block count and the target partition size,
  contains `plc_control_esp32.html`. Supported sizes are 1.375 MiB (V1) and 896 KiB (V2).
- Before each upload, the updater rechecks both OTA partition offsets and sizes and the filesystem
  offset and size. Unknown or mismatched layouts, malformed replies, and connection errors are
  blocked. A missing endpoint (HTTP 404) is assumed to be V1 and permits only V1 images; that
  assumption can be wrong, so verify older devices manually. If the device reports V2 or newer
  firmware but has no partition endpoint, its layout is unknown and uploads are blocked. Firmware image
  layout is inferred from its `V1...` or `V2...` version string, not proven by the `.bin`; an
  unknown version is blocked. Custom firmware must use the matching layout and version family.
- The updater cannot repartition a device: use the one-time USB procedure in [README](../README.md#usb-installation-and-recovery)
  to move from V1 to V2. Existing V2 devices without `/api/partitions` need a compatible firmware
  containing this endpoint installed by another trusted method before the updater accepts V2 images.
- In the unit (firmware from V1.0.7 on): a new firmware runs on probation and confirms itself only when its
  network works (IP address for 20 s). If it crashes or reboots before, or has no IP after 120 s with
  link, the bootloader starts the previous firmware again. `/api/info` -> `esp32_info.firmware_confirmed`.
- A broken filesystem image never makes a unit unreachable: the firmware and its API keep running, only
  the web interface is missing until a good image is uploaded.
- Stop TestBench and make the test bench safe first - the PLCs restart.
- An interrupted firmware upload leaves the old firmware running; an interrupted filesystem upload
  leaves the web interface broken until the next successful upload.

Tests: `python -m unittest discover -s tools -p test_plc_updater.py`.
