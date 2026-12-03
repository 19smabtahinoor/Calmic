# Calmic: AI background noise removal for meetings

[![Support Calmic](https://img.shields.io/badge/Support%20Calmic-SupportKori-000000?style=for-the-badge)](https://www.supportkori.com/smabtahinoor)

Calmic removes background noise (fans, typing, traffic, barking dogs, kids, AC hum…) from your
microphone in real time. It works with **any** meeting or voice app: Zoom, Google Meet, Microsoft Teams,
Discord, Slack, Skype, WhatsApp Desktop, OBS…

It runs on **Windows, macOS and Linux**.

## How it works

```
Your real mic ──► Calmic (AI noise removal) ──► Calmic Input ──► Calmic Microphone ──► Zoom / Meet / Teams
```

Desktop apps can't change another app's microphone, so Calmic installs its own virtual microphone,
**Calmic Microphone**, and you pick it in your meeting app once. Krisp works the same way.

| OS      | Virtual microphone                                    | Pick this mic in your meeting app |
| ------- | ----------------------------------------------------- | --------------------------------- |
| Windows | Calmic's own driver, installed with the app           | `Calmic Microphone`               |
| macOS   | Calmic's own driver, installed with the app (`.pkg`)  | `Calmic Microphone`               |
| Linux   | Created by Calmic (PulseAudio / PipeWire), one click  | `Calmic_Microphone`               |

How the drivers are built, tested and signed: [drivers/README.md](drivers/README.md). Builds without
the driver fall back to the free [VB-Cable](https://vb-audio.com/Cable/) (Windows) or
[BlackHole](https://existential.audio/blackhole/) (macOS).

### Noise removal engines

| Option       | Engine                     | Best for                                            |
| ------------ | -------------------------- | --------------------------------------------------- |
| **Maximum** (default) | GTCRN neural network | Removes almost everything that isn't your voice |
| **Lite**     | RNNoise neural network     | Older / slower computers                            |
| **Basic**    | Speex DSP                  | Steady hiss and hum only                            |

In testing, Maximum removed about 34 dB of fan-like noise plus electrical hum, compared with about
10 dB for Lite and Basic.

Everything runs locally on your computer: no audio is ever sent to the internet.

## Run from source

Requires [Node.js](https://nodejs.org) 20+.

```bash
npm install
npm start
```

## Build installers

```bash
npm run driver:win   # Windows driver (Visual Studio + WDK), see drivers/README.md for signing
npm run dist:win     # Windows  -> release/Calmic-Setup.exe

npm run driver:mac   # macOS driver (Xcode)
npm run dist:mac     # macOS    -> release/Calmic.pkg       (must be built on a Mac)

npm run dist:linux   # Linux    -> release/Calmic.AppImage and Calmic.deb
```

Each installer has to be built on its own OS.

The website in `website/` reads the repository from its own address (`OWNER.github.io/REPO`) and links
to `releases/latest/download/...`, so its download buttons always point at the newest GitHub Release.

## Using it

1. Install Calmic. On Windows and macOS the installer also sets up Calmic Microphone (your computer asks
   for permission once). On Linux, click **Create** in the app.
2. Open Calmic and pick your real microphone. It sends the clean voice to Calmic Input automatically.
3. In your meeting app, choose **Calmic Microphone**:
   - **Zoom**: Settings → Audio → Microphone
   - **Google Meet**: ⋮ → Settings → Audio → Microphone
   - **Teams**: Settings → Devices → Microphone
4. Optional: set the meeting app's own noise suppression to Low/Off. Calmic already does this job.

Other features:

- Closing the window keeps Calmic running in the system tray.
- **Ctrl+Alt+N** (⌘+Alt+N on Mac) turns noise removal on or off from anywhere.
- When noise removal is off, your voice still passes through unfiltered, so you are never muted by accident.
- Advanced settings: a noise gate (full silence when you're not talking), output volume, "hear yourself"
  monitoring, and start at login.

## Project structure

```
src/main/main.js             Electron main process: window, tray, shortcut, permissions, app:// protocol
src/main/preload.js          Safe bridge between the UI and the main process
src/main/linuxVirtualMic.js  Creates/removes the PulseAudio/PipeWire virtual mic on Linux
src/main/calmicDriver.js     Installs/removes Calmic Microphone on Windows and macOS from Settings
drivers/windows/             Windows kernel audio driver, install script, signing tools
drivers/macos/               macOS Core Audio driver build (configured BlackHole)
build/installer.nsh          Windows installer step that installs the driver
build/pkg-scripts/           macOS installer step that installs the driver
electron-builder.config.js   Installer configuration (bundles drivers when built)
src/renderer/audioEngine.js  Audio pipeline: mic → AI denoiser → noise gate → gain → virtual device
src/renderer/renderer.js     UI logic, device selection, setup guide
src/renderer/index.html      UI
scripts/make-icon.js         Generates build/icon.png
```

Noise suppression models come from
[@sapphi-red/web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor) (MIT).

## Support Calmic

Calmic is free and open source. If it makes your calls better, you can support its development:

**[Support me on SupportKori](https://www.supportkori.com/smabtahinoor)**

Every contribution helps cover driver signing and keeps Calmic free for everyone.
