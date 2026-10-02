"""PlatformIO pre-script: one version number for firmware and web interface.

Reads version.txt (project root, e.g. "V1.0.7") and
- passes it to the firmware as FW_VERSION (main.cpp, /api/info, /api/status),
- writes data/version.json, which goes into the LittleFS image with the web
  interface (plc_control_esp32.html shows both and warns if they differ).
Runs before every build / buildfs / upload. Change the version only in version.txt.
"""
import json
import os

Import("env")  # noqa: F821 - provided by PlatformIO

root = env.subst("$PROJECT_DIR")  # noqa: F821
with open(os.path.join(root, "version.txt"), encoding="utf-8") as f:
    version = f.read().strip() or "dev"

env.Append(CPPDEFINES=[("FW_VERSION", env.StringifyMacro(version))])  # noqa: F821

data_dir = env.subst("$PROJECT_DATA_DIR")  # noqa: F821
target = os.path.join(data_dir, "version.json")
content = json.dumps({"version": version}) + "\n"
try:
    with open(target, encoding="utf-8") as f:
        current = f.read()
except OSError:
    current = ""
if current != content:
    os.makedirs(data_dir, exist_ok=True)
    with open(target, "w", encoding="utf-8", newline="\n") as f:
        f.write(content)
print(f"ESP-PLC version {version} (version.txt -> FW_VERSION, data/version.json)")
