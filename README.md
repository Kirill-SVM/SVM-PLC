# Simple SVM-PLC How-To

This guide assumes you have an SVM-PLC with a pre-flashed ESP board using the V1 partition layout. Give an AI the SVM-PLC skill, describe your machine, and let the AI prepare and build your firmware; then update the board over your local network. You do not need PlatformIO or the ESP32 toolchain installed. You do need a GitHub account, and the AI must have authorized access to your GitHub account and the GitHub Actions workflow in your own fork.

If your board is blank, unresponsive, or uses the V2 partition layout, see [USB installation and recovery](#usb-installation-and-recovery) at the end.

## 1. Give the skill to your AI

1. Open [SKILL.md](./SKILL.md) in this repository.
2. Copy the whole file into your AI tool's skill, project-instructions, or custom-prompt area. If the AI supports file attachments, attach the file instead.
3. Tell the AI what you want the machine to do. For example:

   > Use the SVM-PLC skill. When the tank-low sensor is active, open the refill valve. Close it when the high-level sensor activates, or after 10 seconds, whichever happens first. Keep the valve closed if PLC communication is lost.

The AI should ask you for missing details such as the exact sensor and valve channels, signal polarity, and safe behavior on faults. Answer those questions; do not guess the physical wiring.

## 2. Let the AI prepare and build your project

The AI should create or use a **private** repository under your GitHub account, make the firmware and GUI changes, push them there, and wait for the **SVM-PLC Build** workflow. A successful build produces an artifact containing `bootloader.bin`, `partitions.bin`, `firmware.bin`, and `littlefs.bin`.

You must authorize the AI's GitHub integration or terminal access for it to do those steps. Never paste your GitHub password or access token into a chat. If your AI cannot access GitHub or Actions, it should tell you rather than claim the build succeeded. Use the fallback steps below in that case.

## 3. Update your pre-flashed board

The AI should give you the successful Actions run or artifact link and prompt you to install the images. Keep the device powered and connected to your trusted local network; do not expose its update page to the public internet. Make the machine safe before updating: restarting the PLC can change its outputs.

For a board with the V1 layout:

1. Open the SVM-PLC web page in your browser.
2. Open **Firmware Update** and sign in if prompted.
3. Download and extract the `SVM-PLC-...` artifact from the Actions run.
4. Upload `firmware.bin` in the firmware section.
5. Upload `littlefs.bin` in the filesystem section. For a complete update, upload both files. This replaces the stored web files, including the channel list; back up any changes first.
6. Wait for both uploads to report success. Uploading stages the new image but does not reboot the device automatically; select **Reboot Now** only after both uploads succeeded.
7. After the device restarts, reload its web page and check that it works.

Do not remove power during an upload. If an upload fails, read the error and ask the AI for help before rebooting. The [PLC Updater](./tools/README.md) is an alternative for finding and updating devices, with partition compatibility checks.

The browser updater cannot change partition tables or verify that an arbitrary image matches the board. Do not upload these V1-layout images to a V2 or unknown layout; use the USB procedure below to migrate a V2 board. Some older firmware cannot report its layout, so confirm it before updating.

## If the AI cannot access GitHub

You can still create the private copy yourself; the AI can then work in it if your tool supports repository access.

1. Create your own fork of the public SVM-PLC repository on GitHub. Use your personal GitHub account and keep the fork under that account. This is the repository you will edit and push to for your machine-specific work.
2. Clone your fork locally and push the default `main` branch so the GitHub Actions workflow is available in your fork. The workflow is inherited from the upstream repo and will run there after your push.
3. Open PowerShell or a terminal and run these commands, replacing `YOUR-USERNAME` and `YOUR-FORK-REPO` with your GitHub username and your fork name:

   ```sh
   git clone --single-branch https://github.com/YOUR-USERNAME/YOUR-FORK-REPO.git my-machine
   cd my-machine
   git remote add upstream https://github.com/SVMtec/SVM-PLC.git
   git fetch upstream
   git branch --set-upstream-to=origin/main main
   ```

This keeps your machine project in your own repository and lets GitHub Actions build it from your fork. The workflow runs when you push commits to your fork, not when you only change a local clone. Do not use a normal fork as a private project for production code if you need the repository to remain private; this workflow assumes a personal fork where you keep your machine-specific changes and trigger builds from that fork.

## Important

- The workflow builds the files; it does **not** upload them to the device.
- Automatic OTA deployment is not configured. A hosted GitHub runner normally cannot reach a device on your private network, and the current device update interface is not protected for direct internet access.
- Terminal and Simulator require the browser's admin login, as do Calibration and Firmware Update. This is a UI restriction, not server-side authentication; use only on a trusted network.
- The Terminal tab sends raw ASCII commands to the PLC. Some commands can change outputs or settings; use them only when it is safe to do so.
- The browser Simulator must be started manually after each page reload. It cannot start while a real PLC is connected and stops if one connects. It does not isolate custom GUIs or other clients that call the device's API directly, so do not rely on it for machine safety.
- Machine control logic belongs in firmware code such as `src/main.cpp` or a dedicated module under `src/`. The custom screen belongs in `data/js/customMachineGui.js`; it must not be responsible for safety-critical behavior.
- Change `version.txt` when preparing a new firmware version.

## USB installation and recovery

Use this option for a blank WT32-ETH01 board, a device that cannot be updated over the network, or a V2 device migrating to the V1 partition layout. Network updates cannot change the partition table. The images and addresses below are for the WT32-ETH01 target configured in this project, not arbitrary ESP boards.

Make the machine safe and back up any needed settings and channel lists first. Repartitioning or erasing flash can destroy stored data; an erase-all operation also removes saved network and other settings.

1. Download and extract the artifact from a successful **SVM-PLC Build** run.
2. Connect the board to a suitable USB-to-serial adapter and use an ESP32 USB flashing tool, or ask a qualified installer for help. Put the board into serial download mode as required by its hardware.
3. Flash all four files from the same artifact at these addresses:

   | File | Flash address |
   | --- | --- |
   | `bootloader.bin` | `0x1000` |
   | `partitions.bin` | `0x8000` |
   | `firmware.bin` | `0x10000` |
   | `littlefs.bin` | `0x290000` |

4. Restart the board and confirm that its web page loads. Configure network settings again if they were erased.

Once the V1 layout is installed, subsequent updates can use the network procedure above.
