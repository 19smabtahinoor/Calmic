# Calmic: AI background noise removal for meetings

[![Support Calmic](https://img.shields.io/badge/Support%20Calmic-SupportKori-000000?style=for-the-badge)](https://www.supportkori.com/smabtahinoor)

Calmic removes background noise (fans, typing, traffic, barking dogs, kids, AC hum…) from your
microphone in real time. It works with **any** meeting or voice app: Zoom, Google Meet, Microsoft Teams,
Discord, Slack, Skype, WhatsApp Desktop, OBS…

It runs on **Windows, macOS and Linux**.

## How it works

```
Your real mic ──► Calmic (AI noise removal) ──► Virtual audio device ──► Zoom / Meet / Teams
                                                                              (select it as microphone)
```

Desktop apps can't modify another app's microphone directly, so Calmic sends the cleaned audio into a
**virtual microphone** that you select in your meeting app (Krisp and NoiseTorch work the same way).

| OS      | Virtual device                                  | Pick this mic in your meeting app        |
| ------- | ----------------------------------------------- | ---------------------------------------- |
| Windows | [VB-Audio Virtual Cable](https://vb-audio.com/Cable/) (free) | `CABLE Output (VB-Audio Virtual Cable)` |
| macOS   | [BlackHole 2ch](https://existential.audio/blackhole/) (free, or `brew install blackhole-2ch`) | `BlackHole 2ch` |
| Linux   | Created by Calmic itself (PulseAudio / PipeWire), one click | `Calmic_Microphone` |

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
npm run dist:win     # Windows  -> release/Calmic Setup x.y.z.exe
npm run dist:mac     # macOS    -> release/Calmic-x.y.z.dmg     (must be built on a Mac)
npm run dist:linux   # Linux    -> release/Calmic-x.y.z.AppImage and .deb
```

Each installer has to be built on its own OS (or in CI with a runner for each OS).

## Publishing (downloads + website)

The repository includes two GitHub Actions workflows:

- `.github/workflows/release.yml` builds the Windows, macOS and Linux installers and attaches them to a
  GitHub Release whenever you push a version tag.
- `.github/workflows/pages.yml` publishes the website in `website/` to GitHub Pages on every push to `main`.

To ship a new version:

```bash
git tag v1.0.1
git push origin v1.0.1
```

The website reads the repository from its own address (`OWNER.github.io/REPO`) and links to
`releases/latest/download/...`, so its download buttons always point at the newest release.

## Using it

1. Install the virtual device for your OS (see the table above). On Linux, click **Create virtual
   microphone** in the app.
2. Open Calmic, pick your real microphone, and set **Send clean audio to** to the ★ virtual device.
3. In your meeting app, choose the virtual microphone:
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
