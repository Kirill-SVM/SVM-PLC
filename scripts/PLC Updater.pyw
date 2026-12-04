"""SVM-PLC Updater - find all SVM-PLCs on the network, show their versions and
update firmware.bin and/or littlefs.bin on all (or selected) units.

Only the Python standard library is used (tkinter, socket, http.client).

- Scan: UDP discovery (port 30718, request 00 00 00 F6) on every network
  adapter, then /api/info (ESP firmware version, MAC) and /version.json
  (web interface version) of every unit. Addresses in other subnets can be
  added by hand.
- Files: firmware.bin and/or littlefs.bin (e.g. from .pio/build/wt32-eth01 or
  firmware/<version>/). The version inside the files is shown before the update
  (firmware: "SVM PLC Control <version>", filesystem: data/version.json).
- Update: POST /api/firmware/update and /api/filesystem/update (multipart),
  then POST /api/restart, wait until the unit answers again and check the new
  versions. Several units in parallel (setting), units can be excluded
  (click the first column).
"""

from __future__ import annotations

import functools
import hashlib
import http.client
import json
import operator
import os
import queue
import re
import socket
import struct
import threading
import time
import uuid
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

try:
    import tkinter as tk
    from tkinter import filedialog, messagebox, ttk
except ImportError:      # core functions stay usable (tests / command line)
    tk = None

APP_TITLE = "SVM-PLC Updater"
UDP_PORT = 30718
DISCOVERY_REQUEST = bytes.fromhex("000000F6")
DISCOVERY_REPLY = bytes.fromhex("000000F8")
HTTP_TIMEOUT = 5.0
UPLOAD_TIMEOUT = 180.0          # writing 1.4 MB to flash can take a while
REBOOT_TIMEOUT = 90.0
SETTINGS_FILE = Path.home() / ".svm_plc_updater.json"
ESP_IMAGE_MAGIC = 0xE9

PARTITION_LAYOUTS = {
    "V1": {"ota_0": (0x10000, 0x140000), "ota_1": (0x150000, 0x140000),
           "filesystem": (0x290000, 0x160000)},
}


# =============================================================================
# discovery and device information
# =============================================================================

def local_ipv4_addresses() -> list[str]:
    addrs = set()
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if not ip.startswith("127."):
                addrs.add(ip)
    except OSError:
        pass
    try:
        import psutil  # optional, finds all adapters reliably
        for nics in psutil.net_if_addrs().values():
            for a in nics:
                if a.family == socket.AF_INET and not a.address.startswith("127."):
                    addrs.add(a.address)
    except Exception:  # noqa: BLE001
        pass
    return sorted(addrs)


def discover(timeout: float = 2.0, local_ips: list[str] | None = None, port: int = UDP_PORT,
             targets: list[str] | None = None) -> dict[str, str]:
    """{ip: identification} of all units answering the UDP discovery.
    The request is sent from every adapter separately (Windows sends a broadcast
    to 255.255.255.255 otherwise through one adapter only)."""
    found: dict[str, str] = {}
    socks = []
    for ip in (local_ips if local_ips is not None else local_ipv4_addresses()) or [""]:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            s.bind((ip, 0))
            for dest in targets or ["255.255.255.255"]:
                s.sendto(DISCOVERY_REQUEST, (dest, port))
            s.setblocking(False)
            socks.append(s)
        except OSError:
            s.close()
    end = time.monotonic() + timeout
    try:
        while time.monotonic() < end and socks:
            got = False
            for s in socks:
                try:
                    data, addr = s.recvfrom(2048)
                except (BlockingIOError, OSError):
                    continue
                got = True
                if data[:4] == DISCOVERY_REPLY:
                    ident = data[4:].decode("ascii", "replace").strip("\x00\r\n ")
                    found.setdefault(addr[0], ident or "(no identification)")
            if not got:
                time.sleep(0.02)
    finally:
        for s in socks:
            s.close()
    return found


class HTTPStatusError(OSError):
    def __init__(self, status: int, path: str):
        super().__init__(f"HTTP {status} for {path}")
        self.status = status


def http_json(ip: str, path: str, timeout: float = HTTP_TIMEOUT, method: str = "GET"):
    host, _, port = ip.partition(":")
    c = http.client.HTTPConnection(host, int(port or 80), timeout=timeout)
    try:
        c.request(method, path, headers={"Connection": "close", "Accept": "application/json"})
        r = c.getresponse()
        body = r.read()
        if r.status != 200:
            raise HTTPStatusError(r.status, path)
        return json.loads(body.decode("utf-8", "replace") or "{}")
    finally:
        c.close()


def read_partition_layout(ip: str, timeout: float = HTTP_TIMEOUT) -> tuple[str, bool]:
    """Return layout and whether it was verified. Only a missing endpoint implies legacy V1."""
    try:
        result = http_json(ip, "/api/partitions", timeout)
    except HTTPStatusError as exc:
        if exc.status == 404:
            info = http_json(ip, "/api/info", timeout)
            if not isinstance(info, dict) or not isinstance(info.get("esp32_info"), dict):
                raise ValueError("invalid device information for legacy partition assumption")
            version = info["esp32_info"].get("firmware_version")
            if version is not None and not isinstance(version, str):
                raise ValueError("invalid firmware version in device information")
            major = re.match(r"^V([0-9]+)(?:\.|$)", version, re.IGNORECASE) if version else None
            if major and major.group(1) != "1":
                return "Unknown", False
            return "V1", False
        raise
    if not isinstance(result, dict) or result.get("success") is not True:
        raise ValueError("invalid partition response")
    partitions = result.get("partitions")
    if not isinstance(partitions, dict):
        raise ValueError("partition information is missing")
    for layout, expected in PARTITION_LAYOUTS.items():
        if all(isinstance(partitions.get(name), dict)
               and partitions[name].get("offset") == offset
               and partitions[name].get("size") == size
               for name, (offset, size) in expected.items()):
            return layout, True
    return "Unknown", True


def read_versions(ip: str, timeout: float = HTTP_TIMEOUT) -> dict:
    """ESP firmware version, web interface version, MAC, PLC identification of one unit."""
    out = {"fw": "", "web": "", "mac": "", "plc": "", "error": "", "confirmed": None,
           "layout": "", "layout_verified": False, "layout_error": ""}
    try:
        info = http_json(ip, "/api/info", timeout)
        esp = info.get("esp32_info") or {}
        out["fw"] = esp.get("firmware_version") or "undefined"   # firmware before V1.0.7 does not report it
        out["mac"] = esp.get("mac_address", "")
        out["confirmed"] = esp.get("firmware_confirmed")     # None: firmware without rollback protection
        out["plc"] = (info.get("plc_info") or {}).get("version", "")
    except (OSError, ValueError, http.client.HTTPException) as exc:
        out["error"] = str(exc)
        return out
    try:
        out["web"] = (http_json(ip, "/version.json", timeout).get("version") or "").strip() or "undefined"
    except (OSError, ValueError, http.client.HTTPException):
        out["web"] = "undefined"
    try:
        out["layout"], out["layout_verified"] = read_partition_layout(ip, timeout)
    except (OSError, ValueError, http.client.HTTPException) as exc:
        out["layout_error"] = str(exc)
    return out


# =============================================================================
# image files
# =============================================================================

# the new firmware must accept the next update over the network again
FIRMWARE_MARKERS = (b"SVM PLC Control", b"/api/firmware/update", b"/api/filesystem/update", b"/api/restart")

def version_layout(version: str) -> str | None:
    match = re.match(r"^V(1)(?:\.|$)", version, re.IGNORECASE)
    return f"V{match.group(1)}" if match else None


def check_esp_image(data: bytes) -> str:
    """Structure of an ESP32 application image: segments, checksum, appended SHA-256.
    '' = valid, otherwise the problem (truncated / damaged file, other chip)."""
    if len(data) < 24 or data[0] != ESP_IMAGE_MAGIC:
        return "not an ESP32 application image (first byte is not 0xE9)"
    n_seg = data[1]
    chip = struct.unpack_from("<H", data, 12)[0]
    if chip != 0:
        return f"image is for another chip (chip id {chip}, the SVM-PLC is an ESP32 = 0)"
    if not 1 <= n_seg <= 16:
        return f"invalid number of segments ({n_seg})"
    off, checksum = 24, 0xEF
    for _ in range(n_seg):
        if off + 8 > len(data):
            return "file is truncated (segment header missing)"
        _addr, length = struct.unpack_from("<II", data, off)
        off += 8
        if off + length > len(data):
            return "file is truncated (segment data missing)"
        seg = data[off:off + length]
        checksum ^= functools.reduce(operator.xor, seg, 0)
        off += length
    off += 15 - (off % 16)                    # checksum byte ends a 16-byte block
    if off >= len(data):
        return "file is truncated (checksum missing)"
    if data[off] != checksum:
        return "checksum wrong - file damaged"
    off += 1
    if data[23]:                              # SHA-256 appended
        if off + 32 > len(data):
            return "file is truncated (SHA-256 missing)"
        if hashlib.sha256(data[:off]).digest() != data[off:off + 32]:
            return "SHA-256 wrong - file damaged"
    return ""


def firmware_file_info(path: str) -> tuple[str, str]:
    """(version, problem) of a firmware.bin; problem '' = safe to flash."""
    try:
        data = Path(path).read_bytes()
    except OSError as exc:
        return "", str(exc)
    if not data or data[0] != ESP_IMAGE_MAGIC:
        if b"littlefs" in data[:16]:
            return "", "this is a filesystem image (littlefs.bin), not a firmware"
        return "", "not an ESP32 application image (first byte is not 0xE9)"
    m = re.search(rb"SVM PLC Control (V[0-9][0-9A-Za-z.\-_]*)", data)
    version = m.group(1).decode() if m else "unknown (built before V1.0.7)"
    problem = check_esp_image(data)
    if problem:
        return version, problem
    max_size = max(layout["ota_0"][1] for layout in PARTITION_LAYOUTS.values())
    if len(data) > max_size:
        return version, f"too large for supported firmware partitions ({len(data)} > {max_size} bytes)"
    missing = [m.decode() for m in FIRMWARE_MARKERS if m not in data]
    if missing:
        return version, ("not an SVM-PLC firmware with network update (missing: " + ", ".join(missing)
                         + ") - after flashing it the unit could not be updated over the network any more")
    return version, ""


def littlefs_geometry(data: bytes) -> tuple[int, int] | None:
    """(block_size, block_count) from the LittleFS superblock (block 0 or its copy in block 1)."""
    for base in (0, 4096):
        if data[base + 8:base + 16] == b"littlefs" and len(data) >= base + 32:
            _version, block_size, block_count = struct.unpack_from("<III", data, base + 20)
            return block_size, block_count
    return None


def filesystem_file_info(path: str) -> tuple[str, str]:
    """(version, problem) of a littlefs.bin; problem '' = safe to flash."""
    try:
        data = Path(path).read_bytes()
    except OSError as exc:
        return "", str(exc)
    if data[:1] == bytes([ESP_IMAGE_MAGIC]):
        return "", "this is a firmware image (firmware.bin), not a filesystem image"
    geo = littlefs_geometry(data)
    if geo is None:
        return "", "no LittleFS image (superblock 'littlefs' missing)"
    m = re.search(rb'\{"version":\s*"([^"]{1,40})"\}', data)
    version = m.group(1).decode() if m else "unknown (no version.json)"
    block_size, block_count = geo
    if block_size * block_count != len(data):
        return version, (f"file size {len(data)} does not match the filesystem ({block_count} x {block_size} "
                         "bytes) - file damaged or truncated")
    layout = next((name for name, parts in PARTITION_LAYOUTS.items()
                   if len(data) == parts["filesystem"][1]), None)
    if layout is None:
        return version, f"unsupported filesystem partition size ({len(data)} bytes)"
    version_family = version_layout(version)
    if version != "unknown (no version.json)" and version_family is None:
        return version, f"unsupported filesystem version ({version})"
    if version_family and version_family != layout:
        return version, f"filesystem version indicates {version_family} but image size indicates {layout}"
    if b"plc_control_esp32.html" not in data:
        return version, "web interface plc_control_esp32.html not found in the image"
    return version, ""


# =============================================================================
# update
# =============================================================================

def check_update_compatibility(ip: str, fw_file: str | None, fs_file: str | None) -> str:
    """Return an error before any upload, or an empty string when the checks pass."""
    if not fw_file and not fs_file:
        return "no update files selected"
    try:
        layout, _verified = read_partition_layout(ip)
    except (OSError, ValueError, http.client.HTTPException) as exc:
        return f"could not check device partitions: {exc}"
    if layout not in PARTITION_LAYOUTS:
        return "device has an unknown partition layout; network update blocked"
    parts = PARTITION_LAYOUTS[layout]
    if fw_file:
        version, problem = firmware_file_info(fw_file)
        if problem:
            return f"firmware: {problem}"
        family = version_layout(version)
        if family is None:
            return "firmware version does not identify the supported V1 layout"
        if family != layout:
            return f"firmware {family} does not match device partition layout {layout}; USB repartition required"
        try:
            size = Path(fw_file).stat().st_size
        except OSError as exc:
            return f"firmware: {exc}"
        if size > min(parts["ota_0"][1], parts["ota_1"][1]):
            return f"firmware is too large for {layout} OTA slots"
    if fs_file:
        _version, problem = filesystem_file_info(fs_file)
        if problem:
            return f"filesystem: {problem}"
        try:
            size = Path(fs_file).stat().st_size
        except OSError as exc:
            return f"filesystem: {exc}"
        if size != parts["filesystem"][1]:
            return f"filesystem image does not match device partition layout {layout}; USB repartition required"
    return ""


def upload(ip: str, path: str, file_path: str, progress=None, timeout: float = UPLOAD_TIMEOUT) -> dict:
    """POST a .bin as multipart/form-data, streaming with progress(sent, total)."""
    host, _, port = ip.partition(":")
    data = Path(file_path).read_bytes()
    boundary = "----svmplc" + uuid.uuid4().hex
    name = Path(file_path).name if file_path.lower().endswith(".bin") else "image.bin"
    head = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"update\"; filename=\"{name}\"\r\n"
            "Content-Type: application/octet-stream\r\n\r\n").encode()
    tail = f"\r\n--{boundary}--\r\n".encode()
    total = len(head) + len(data) + len(tail)
    c = http.client.HTTPConnection(host, int(port or 80), timeout=timeout)
    try:
        c.putrequest("POST", path)
        c.putheader("Content-Type", f"multipart/form-data; boundary={boundary}")
        c.putheader("Content-Length", str(total))
        c.putheader("Connection", "close")
        c.endheaders()
        c.send(head)
        sent = len(head)
        chunk = 8192
        for i in range(0, len(data), chunk):
            c.send(data[i:i + chunk])
            sent += len(data[i:i + chunk])
            if progress:
                progress(sent, total)
        c.send(tail)
        if progress:
            progress(total, total)
        r = c.getresponse()
        body = r.read().decode("utf-8", "replace")
        if r.status != 200:
            raise OSError(f"HTTP {r.status}: {body[:200]}")
        res = json.loads(body or "{}")
        if not res.get("success"):
            raise OSError(res.get("message") or "update failed")
        return res
    finally:
        c.close()


def restart(ip: str) -> None:
    try:
        http_json(ip, "/api/restart", HTTP_TIMEOUT, method="POST")
    except (OSError, ValueError, http.client.HTTPException):
        pass                    # the unit may close the connection while restarting


def wait_until_back(ip: str, timeout: float = REBOOT_TIMEOUT, initial_wait: float = 3.0,
                    stop: threading.Event | None = None) -> dict | None:
    time.sleep(initial_wait)
    end = time.monotonic() + timeout
    while time.monotonic() < end and not (stop and stop.is_set()):
        v = read_versions(ip, timeout=2.0)
        if not v["error"]:
            return v
        time.sleep(1.0)
    return None


def update_unit(ip: str, fw_file: str | None, fs_file: str | None, do_restart: bool = True,
                status=None, stop: threading.Event | None = None, expect: dict | None = None,
                reboot_timeout: float = REBOOT_TIMEOUT, initial_wait: float = 3.0,
                confirm_timeout: float = 90.0) -> tuple[bool, str]:
    """Update one unit. status(text) reports progress. Returns (ok, message)."""
    say = status or (lambda _t: None)
    expect = expect or {}
    try:
        problem = check_update_compatibility(ip, fw_file, fs_file)
        if problem:
            return False, problem
        for kind, path, endpoint in (("firmware", fw_file, "/api/firmware/update"),
                                     ("filesystem", fs_file, "/api/filesystem/update")):
            if not path:
                continue
            if stop and stop.is_set():
                return False, "cancelled"
            last = [-1]

            def prog(sent, total, kind=kind, last=last):
                pct = int(100 * sent / total)
                if pct - last[0] >= 5 or (pct == 100 and last[0] != 100):
                    last[0] = pct
                    say(f"{kind} {pct} %")
            say(f"{kind} 0 %")
            upload(ip, endpoint, path, prog)
            say(f"{kind} written")
        if not do_restart:
            return True, "written - restart pending"
        say("restarting ...")
        restart(ip)
        v = wait_until_back(ip, reboot_timeout, initial_wait, stop)
        if v is None:
            return False, "written, but the unit did not answer after the restart"
        if fw_file and v.get("confirmed") is False:
            # new firmware runs on probation: it confirms itself when its network works,
            # otherwise the bootloader returns to the previous firmware
            say("waiting until the new firmware confirms itself ...")
            end = time.monotonic() + confirm_timeout
            while v.get("confirmed") is False and time.monotonic() < end and not (stop and stop.is_set()):
                time.sleep(1.0)
                w = read_versions(ip, timeout=2.0)
                if not w["error"]:
                    v = w
            if v.get("confirmed") is False:
                return False, "new firmware not confirmed yet - check the unit (it may return to the old firmware)"
        problems = []
        if fw_file and expect.get("fw") and expect["fw"].startswith("V") and v["fw"] != expect["fw"]:
            problems.append(f"firmware reports {v['fw']}, expected {expect['fw']} (new firmware rejected / "
                            "rolled back?)")
        if fs_file and expect.get("web") and expect["web"].startswith("V") and v["web"] != expect["web"]:
            problems.append(f"web interface reports {v['web']}, expected {expect['web']}")
        if problems:
            return False, "; ".join(problems)
        return True, f"OK - FW {v['fw']}, web {v['web']}"
    except (OSError, ValueError, http.client.HTTPException) as exc:
        return False, f"failed: {exc}"


# =============================================================================
# GUI
# =============================================================================

def _ip_key(ip: str):
    try:
        return tuple(int(p) for p in ip.split(":")[0].split("."))
    except ValueError:
        return (999,)


if tk is not None:
    class UpdaterApp(tk.Tk):
        COLS = ("sel", "open", "ip", "plc", "fw", "web", "layout", "mac", "status")
        HEAD = {"sel": "Update", "open": "Browser", "ip": "IP address", "plc": "PLC identification", "fw": "ESP firmware",
                "web": "Web interface", "layout": "Partitions", "mac": "MAC", "status": "Status"}
        WIDTH = {"sel": 60, "open": 70, "ip": 135, "plc": 230, "fw": 105, "web": 105,
                 "layout": 115, "mac": 140, "status": 300}

        def __init__(self):
            super().__init__()
            self.title(APP_TITLE)
            self.geometry("1150x620")
            self.minsize(800, 450)
            self.units: dict[str, dict] = {}        # ip -> {ident, fw, web, mac, plc, selected, status}
            self.events: queue.Queue = queue.Queue()
            self.busy = False
            self.stop_event = threading.Event()
            self.settings = self._load_settings()
            self._build()
            self.after(100, self._poll_events)
            self.after(300, self.scan)

        # ---- settings ---------------------------------------------------- #

        def _load_settings(self) -> dict:
            try:
                return json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                return {}

        def _save_settings(self):
            self.settings.update({"fw": self.fw_var.get(), "fs": self.fs_var.get(),
                                  "use_fw": self.use_fw.get(), "use_fs": self.use_fs.get(),
                                  "parallel": self.parallel.get(), "manual": self.manual_var.get(),
                                  "pilot": self.pilot.get()})
            try:
                SETTINGS_FILE.write_text(json.dumps(self.settings, indent=1), encoding="utf-8")
            except OSError:
                pass

        # ---- layout ------------------------------------------------------ #

        def _build(self):
            main = ttk.Frame(self, padding=10)
            main.pack(fill=tk.BOTH, expand=True)

            files = ttk.LabelFrame(main, text="Update files", padding=8)
            files.pack(fill=tk.X)
            self.fw_var = tk.StringVar(value=self.settings.get("fw", ""))
            self.fs_var = tk.StringVar(value=self.settings.get("fs", ""))
            self.use_fw = tk.BooleanVar(value=self.settings.get("use_fw", True))
            self.use_fs = tk.BooleanVar(value=self.settings.get("use_fs", True))
            self.fw_info = ttk.Label(files, text="")
            self.fs_info = ttk.Label(files, text="")
            for row, (label, var, use, info, kind) in enumerate(
                    (("firmware.bin", self.fw_var, self.use_fw, self.fw_info, "fw"),
                     ("littlefs.bin", self.fs_var, self.use_fs, self.fs_info, "fs"))):
                ttk.Checkbutton(files, text=label, variable=use, command=self._check_files).grid(
                    row=2 * row, column=0, sticky="w")
                e = ttk.Entry(files, textvariable=var)
                e.grid(row=2 * row, column=1, sticky="ew", padx=5)
                e.bind("<FocusOut>", lambda _e: self._check_files())
                ttk.Button(files, text="Browse...", command=lambda k=kind: self._browse(k)).grid(
                    row=2 * row, column=2)
                info.grid(row=2 * row + 1, column=1, columnspan=2, sticky="w", padx=5)
            ttk.Button(files, text="Latest build (.pio)", command=self._latest_build).grid(
                row=0, column=3, rowspan=2, padx=(10, 0))
            files.columnconfigure(1, weight=1)

            bar = ttk.Frame(main)
            bar.pack(fill=tk.X, pady=8)
            self.b_scan = ttk.Button(bar, text="Scan network", command=self.scan)
            self.b_scan.pack(side=tk.LEFT)
            ttk.Label(bar, text="  add IP:").pack(side=tk.LEFT)
            self.manual_var = tk.StringVar(value=self.settings.get("manual", ""))
            ttk.Entry(bar, textvariable=self.manual_var, width=26).pack(side=tk.LEFT)
            ttk.Label(bar, text="(blank-separated)", foreground="gray").pack(side=tk.LEFT, padx=4)
            self.b_update = ttk.Button(bar, text="Update selected", command=self.start_update)
            self.b_update.pack(side=tk.RIGHT)
            self.b_cancel = ttk.Button(bar, text="Cancel", command=self.cancel, state=tk.DISABLED)
            self.b_cancel.pack(side=tk.RIGHT, padx=4)
            self.pilot = tk.BooleanVar(value=self.settings.get("pilot", True))
            ttk.Checkbutton(bar, text="first one unit as test", variable=self.pilot).pack(side=tk.RIGHT, padx=8)
            self.parallel = tk.IntVar(value=int(self.settings.get("parallel", 3)))
            ttk.Spinbox(bar, from_=1, to=10, width=3, textvariable=self.parallel).pack(side=tk.RIGHT)
            ttk.Label(bar, text="in parallel:").pack(side=tk.RIGHT, padx=(10, 2))

            sel = ttk.Frame(main)
            sel.pack(fill=tk.X)
            ttk.Button(sel, text="Select all", command=lambda: self._select_all(True)).pack(side=tk.LEFT)
            ttk.Button(sel, text="Select none", command=lambda: self._select_all(False)).pack(side=tk.LEFT,
                                                                                              padx=4)
            ttk.Button(sel, text="Select outdated", command=self._select_outdated).pack(side=tk.LEFT)
            ttk.Label(sel, text="  click 'Update' to include / exclude a unit, 'Open' to show its web interface in the "
                                "browser", foreground="gray").pack(side=tk.LEFT)

            frame = ttk.Frame(main)
            frame.pack(fill=tk.BOTH, expand=True, pady=(6, 0))
            self.tree = ttk.Treeview(frame, columns=self.COLS, show="headings", selectmode="extended")
            for c in self.COLS:
                self.tree.heading(c, text=self.HEAD[c])
                self.tree.column(c, width=self.WIDTH[c], anchor=tk.CENTER if c in ("sel", "open") else tk.W,
                                 stretch=c == "status")
            self.tree.tag_configure("ok", foreground="#13702b")
            self.tree.tag_configure("bad", foreground="#b00020")
            self.tree.tag_configure("off", foreground="#888888")
            sb = ttk.Scrollbar(frame, orient=tk.VERTICAL, command=self.tree.yview)
            self.tree.configure(yscrollcommand=sb.set)
            self.tree.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
            sb.pack(side=tk.RIGHT, fill=tk.Y)
            self.tree.bind("<Button-1>", self._click)
            self.tree.bind("<Double-1>", self._double)
            self.tree.bind("<Motion>", lambda ev: self.tree.configure(
                cursor="hand2" if self.tree.identify_column(ev.x) in ("#1", "#2")
                and self.tree.identify_region(ev.x, ev.y) == "cell" else ""))
            self.tree.bind("<space>", lambda _e: self._toggle_rows(self.tree.selection()))

            self.status = ttk.Label(main, text="", anchor="w")
            self.status.pack(fill=tk.X, pady=(6, 0))
            self.protocol("WM_DELETE_WINDOW", self._close)
            self._check_files()

        # ---- files ------------------------------------------------------- #

        def _browse(self, kind: str):
            var = self.fw_var if kind == "fw" else self.fs_var
            start = os.path.dirname(var.get()) if var.get() else str(Path(__file__).resolve().parent.parent)
            f = filedialog.askopenfilename(parent=self, initialdir=start,
                                           title="firmware.bin" if kind == "fw" else "littlefs.bin",
                                           filetypes=[("Image", "*.bin"), ("All files", "*.*")])
            if f:
                var.set(os.path.normpath(f))
                (self.use_fw if kind == "fw" else self.use_fs).set(True)
                self._check_files()

        def _latest_build(self):
            base = Path(__file__).resolve().parent.parent / ".pio" / "build"
            builds = sorted(base.glob("*/firmware.bin"), key=lambda p: p.stat().st_mtime, reverse=True) \
                if base.is_dir() else []
            if not builds:
                messagebox.showinfo(APP_TITLE, f"No build found in {base}", parent=self)
                return
            d = builds[0].parent
            self.fw_var.set(str(d / "firmware.bin"))
            if (d / "littlefs.bin").exists():
                self.fs_var.set(str(d / "littlefs.bin"))
            self._check_files()

        def _check_files(self) -> bool:
            ok = True
            self.expect = {}
            for use, var, info, func, key in ((self.use_fw, self.fw_var, self.fw_info, firmware_file_info, "fw"),
                                              (self.use_fs, self.fs_var, self.fs_info, filesystem_file_info,
                                               "web")):
                if not use.get():
                    info.configure(text="not updated", foreground="gray")
                    continue
                path = var.get().strip()
                if not path:
                    info.configure(text="choose a file", foreground="gray")
                    ok = False
                    continue
                version, problem = func(path)
                if problem:
                    info.configure(text=f"⚠ {problem}", foreground="#b00020")
                    ok = False
                else:
                    size = os.path.getsize(path)
                    mtime = time.strftime("%Y-%m-%d %H:%M", time.localtime(os.path.getmtime(path)))
                    layout = (version_layout(version) if key == "fw" else
                              next((name for name, parts in PARTITION_LAYOUTS.items()
                                    if size == parts["filesystem"][1]), None))
                    info.configure(text=f"version {version}  -  {layout or 'layout unknown'}"
                                        f"  -  {size / 1024:.0f} kB, {mtime}",
                                   foreground="#13702b")
                    self.expect[key] = version
            if not self.use_fw.get() and not self.use_fs.get():
                ok = False
            self._refresh_marks()
            return ok

        # ---- table ------------------------------------------------------- #

        def _row(self, ip: str):
            u = self.units[ip]
            mark = "☑" if u["selected"] else "☐"
            layout = u.get("layout", "") or ("Unavailable" if u.get("layout_error") else "")
            if layout == "V1" and not u.get("layout_verified"):
                layout = "V1 (assumed)"
            vals = (mark, "Open ↗", ip, u.get("ident", ""), u.get("fw", ""), u.get("web", ""), layout,
                    u.get("mac", ""), u.get("status", ""))
            tag = u.get("tag") or ("" if u["selected"] else "off")
            if self.tree.exists(ip):
                self.tree.item(ip, values=vals, tags=(tag,) if tag else ())
            else:
                ips = sorted(self.units, key=_ip_key)
                self.tree.insert("", ips.index(ip), iid=ip, values=vals, tags=(tag,) if tag else ())

        def _refresh_marks(self):
            for ip in self.units:
                self._row(ip)

        def _click(self, ev):
            if self.tree.identify_region(ev.x, ev.y) != "cell":
                return
            if self.tree.identify_column(ev.x) == "#2":          # Open -> web interface (also while busy)
                ip = self.tree.identify_row(ev.y)
                if ip:
                    webbrowser.open(f"http://{ip}")
                    return "break"
            if self.busy:
                return
            if self.tree.identify_column(ev.x) == "#1":
                ip = self.tree.identify_row(ev.y)
                if ip:
                    self._toggle_rows([ip])
                    return "break"

        def _toggle_rows(self, ips):
            if self.busy:
                return
            for ip in ips:
                self.units[ip]["selected"] = not self.units[ip]["selected"]
                self._row(ip)
            self._update_status_line()

        def _double(self, ev):
            ip = self.tree.identify_row(ev.y)
            if ip and self.tree.identify_column(ev.x) not in ("#1", "#2"):
                webbrowser.open(f"http://{ip}")

        def _select_all(self, on: bool):
            if self.busy:
                return
            for ip, u in self.units.items():
                u["selected"] = on
                self._row(ip)
            self._update_status_line()

        def _select_outdated(self):
            if self.busy:
                return
            self._check_files()
            for ip, u in self.units.items():
                old = ((self.use_fw.get() and self.expect.get("fw") and u.get("fw") != self.expect["fw"]) or
                       (self.use_fs.get() and self.expect.get("web") and u.get("web") != self.expect["web"]))
                u["selected"] = bool(old) and not u.get("unreachable")
                self._row(ip)
            self._update_status_line()

        def _update_status_line(self, text: str | None = None):
            n = sum(1 for u in self.units.values() if u["selected"])
            self.status.configure(text=text if text is not None else
                                  f"{len(self.units)} unit(s) found, {n} selected for the update")

        # ---- events from worker threads ------------------------------------ #

        def _poll_events(self):
            try:
                while True:
                    fn, args = self.events.get_nowait()
                    fn(*args)
            except queue.Empty:
                pass
            self._poll_id = self.after(100, self._poll_events)

        def _post(self, fn, *args):
            self.events.put((fn, args))

        # ---- scan -------------------------------------------------------- #

        def scan(self):
            if self.busy:
                return
            self.busy = True
            self.b_scan.configure(state=tk.DISABLED)
            self.b_update.configure(state=tk.DISABLED)
            self._update_status_line("scanning ...")
            manual = [x for x in re.split(r"[\s,;]+", self.manual_var.get().strip()) if x]
            threading.Thread(target=self._scan_thread, args=(manual,), daemon=True).start()

        def _scan_thread(self, manual):
            found = discover()
            for ip in manual:
                found.setdefault(ip, "(added by hand)")
            with ThreadPoolExecutor(max_workers=16) as ex:
                infos = dict(zip(found, ex.map(read_versions, found)))
            self._post(self._scan_done, found, infos)

        def _scan_done(self, found, infos):
            old_sel = {ip: u["selected"] for ip, u in self.units.items()}
            self.units = {}
            for ch in self.tree.get_children():
                self.tree.delete(ch)
            for ip, ident in found.items():
                v = infos[ip]
                self.units[ip] = {"ident": ident, "fw": v["fw"], "web": v["web"], "mac": v["mac"],
                                  "layout": v["layout"], "layout_verified": v["layout_verified"],
                                  "layout_error": v["layout_error"],
                                  "selected": old_sel.get(ip, not v["error"]),
                                  "status": (f"not reachable: {v['error']}" if v["error"] else
                                             f"partition check failed: {v['layout_error']}" if v["layout_error"]
                                             else "partition layout not reported; V1 assumed"
                                             if v["layout"] == "V1" and not v["layout_verified"]
                                             else "unsupported partition layout" if v["layout"] == "Unknown" else ""),
                                  "tag": "bad" if v["error"] or v["layout_error"] or v["layout"] == "Unknown" else "",
                                  "unreachable": bool(v["error"])}
                self._row(ip)
            self.busy = False
            self.b_scan.configure(state=tk.NORMAL)
            self.b_update.configure(state=tk.NORMAL)
            self._update_status_line()
            self._save_settings()

        # ---- update ------------------------------------------------------ #

        def start_update(self):
            if self.busy:
                return
            if not self._check_files():
                messagebox.showwarning(APP_TITLE, "Choose valid update files first (see the notes under the "
                                                  "file names).", parent=self)
                return
            ips = [ip for ip in sorted(self.units, key=_ip_key) if self.units[ip]["selected"]]
            if not ips:
                messagebox.showinfo(APP_TITLE, "No unit selected.", parent=self)
                return
            what = " and ".join(x for x, on in (("firmware " + self.expect.get("fw", ""), self.use_fw.get()),
                                                 ("web interface " + self.expect.get("web", ""),
                                                  self.use_fs.get())) if on)
            assumed = any(self.units[ip].get("layout") == "V1" and
                          not self.units[ip].get("layout_verified") for ip in ips)
            if not messagebox.askyesno(APP_TITLE, f"Update {what} on {len(ips)} unit(s)?\n\n"
                                       + "\n".join(f"  {ip}  {self.units[ip]['ident']}" for ip in ips[:15])
                                       + ("\n  ..." if len(ips) > 15 else "")
                                       + ("\n\nSome devices do not report partitions. V1 is assumed, not verified; "
                                          "confirm their actual layout before proceeding." if assumed else "")
                                       + "\n\nThe units restart afterwards. Outputs of the PLCs may change "
                                         "state during the restart - make sure the test bench is safe "
                                         "(stop TestBench first). Filesystem uploads replace stored files, "
                                         "including the channel list.", parent=self):
                return
            self._save_settings()
            self.busy = True
            self.stop_event.clear()
            self.b_scan.configure(state=tk.DISABLED)
            self.b_update.configure(state=tk.DISABLED)
            self.b_cancel.configure(state=tk.NORMAL)
            fw = self.fw_var.get().strip() if self.use_fw.get() else None
            fs = self.fs_var.get().strip() if self.use_fs.get() else None
            for ip in ips:
                self.units[ip].update(status="waiting", tag="")
                self._row(ip)
            self._update_status_line(f"updating {len(ips)} unit(s) ...")
            threading.Thread(target=self._update_thread, args=(ips, fw, fs, dict(self.expect),
                                                                max(1, int(self.parallel.get())),
                                                                bool(self.pilot.get())),
                             daemon=True).start()

        def _update_thread(self, ips, fw, fs, expect, parallel, pilot=True):
            def one(ip):
                ok, msg = update_unit(ip, fw, fs, True, lambda t: self._post(self._set_status, ip, t, ""),
                                      self.stop_event, expect)
                self._post(self._set_status, ip, msg, "ok" if ok else "bad")
                if ok:
                    v = read_versions(ip)
                    self._post(self._set_versions, ip, v)
                return ok
            results = []
            rest = ips
            if pilot and len(ips) > 1:
                # one unit first: only if it comes back with the new versions, the others follow
                results.append(one(ips[0]))
                rest = ips[1:]
                if not results[0]:
                    for ip in rest:
                        self._post(self._set_status, ip, "not updated - test unit failed", "")
                    self._post(self._update_done, 0, len(ips), True)
                    return
            if rest and not self.stop_event.is_set():
                with ThreadPoolExecutor(max_workers=parallel) as ex:
                    results += list(ex.map(one, rest))
            self._post(self._update_done, sum(results), len(ips))

        def _set_status(self, ip, text, tag):
            u = self.units.get(ip)
            if u is not None:
                u["status"] = text
                u["tag"] = tag
                self._row(ip)

        def _set_versions(self, ip, v):
            u = self.units.get(ip)
            if u is not None and not v["error"]:
                u.update(fw=v["fw"], web=v["web"], mac=v["mac"] or u.get("mac", ""),
                         layout=v["layout"], layout_verified=v["layout_verified"], layout_error=v["layout_error"])
                self._row(ip)

        def _update_done(self, ok, total, pilot_failed=False):
            self.busy = False
            self.b_scan.configure(state=tk.NORMAL)
            self.b_update.configure(state=tk.NORMAL)
            self.b_cancel.configure(state=tk.DISABLED)
            text = f"update finished: {ok} of {total} unit(s) OK"
            if pilot_failed:
                text = ("update stopped: the test unit failed - the other units were not touched "
                        "(see its status)")
            self._update_status_line(text)
            (messagebox.showinfo if ok == total else messagebox.showwarning)(APP_TITLE, text, parent=self)

        def cancel(self):
            self.stop_event.set()
            self._update_status_line("cancelling - running uploads are finished first ...")

        def _close(self):
            if self.busy and not messagebox.askyesno(APP_TITLE, "An update is running. Quit anyway?\n"
                                                     "(A unit interrupted while writing keeps its old "
                                                     "firmware.)", parent=self):
                return
            self._save_settings()
            try:
                self.after_cancel(self._poll_id)
            except (AttributeError, tk.TclError):
                pass
            self.destroy()


if __name__ == "__main__":
    if tk is None:
        raise SystemExit("tkinter is not available")
    UpdaterApp().mainloop()
