<p align="center">
  <img src="build/icon.png" alt="Calmic logo" width="112" height="112" />
</p>

<h1 align="center">Calmic</h1>

<p align="center">
  AI background noise removal for every meeting app.<br />
  Free and open source for Windows, macOS and Linux.
</p>

<p align="center">
  <a href="https://github.com/19smabtahinoor/Calmic/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/19smabtahinoor/Calmic?style=flat-square&color=000000&label=release" /></a>
  <a href="https://github.com/19smabtahinoor/Calmic/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/19smabtahinoor/Calmic/total?style=flat-square&color=000000" /></a>
  <a href="LICENSE"><img alt="Licence" src="https://img.shields.io/github/license/19smabtahinoor/Calmic?style=flat-square&color=000000" /></a>
</p>

<p align="center">
  <a href="https://www.supportkori.com/smabtahinoor"><img alt="Buy me a coffee" src="https://img.shields.io/badge/Buy%20me%20a%20coffee-SupportKori-000000?style=for-the-badge&logo=buymeacoffee&logoColor=white" /></a>
</p>

<p align="center">
  <img src="website/app-screenshot.png" alt="Calmic removing background noise" width="320" />
</p>

Calmic cleans your microphone in real time. Fans, keyboard clicks, traffic, a barking dog, the air
conditioner: the people on your call hear your voice and not the room. It works with Zoom, Google Meet,
Microsoft Teams, Discord, Slack, WhatsApp Desktop, OBS and any other app that lets you pick a microphone.

The noise removal runs on your computer. No audio is uploaded anywhere, and there is no account to create.

## Download

| Platform | File | Requirements |
| -------- | ---- | ------------ |
| Windows  | [Calmic-Setup.exe](https://github.com/19smabtahinoor/Calmic/releases/latest/download/Calmic-Setup.exe) | Windows 10 or 11, 64-bit |
| macOS    | [Calmic.pkg](https://github.com/19smabtahinoor/Calmic/releases/latest/download/Calmic.pkg) | macOS 12 or later, Apple silicon or Intel |
| Linux    | [Calmic.AppImage](https://github.com/19smabtahinoor/Calmic/releases/latest/download/Calmic.AppImage) or [Calmic.deb](https://github.com/19smabtahinoor/Calmic/releases/latest/download/Calmic.deb) | x64, PulseAudio or PipeWire |

Older versions are on the [releases page](https://github.com/19smabtahinoor/Calmic/releases).

## How it works

An app can't change which microphone Zoom or Meet listens to. So Calmic adds a virtual microphone,
**Calmic Microphone**, and sends your cleaned-up voice into it. You choose Calmic Microphone in your
meeting app once, and from then on every call goes through Calmic.

```
Your microphone ──► Calmic (AI noise removal) ──► Calmic Input ──► Calmic Microphone ──► Zoom / Meet / Teams
```

| OS      | Where Calmic Microphone comes from                        | Name in your meeting app |
| ------- | --------------------------------------------------------- | ------------------------ |
| Windows | Calmic's own audio driver, installed by the installer     | `Calmic Microphone`      |
| macOS   | Calmic's own audio driver, installed by the `.pkg`        | `Calmic Microphone`      |
| Linux   | A PulseAudio/PipeWire device Calmic creates with one click | `Calmic_Microphone`      |

The Windows and macOS drivers need to be signed (by Microsoft and Apple) before they can ship in an
installer; [drivers/README.md](drivers/README.md) explains the process. A build without the driver still
works: it uses the free [VB-Cable](https://vb-audio.com/Cable/) (Windows) or
[BlackHole](https://existential.audio/blackhole/) (macOS) instead, and the app walks you through
installing it.

### Noise removal modes

| Mode                  | Engine                 | Use it for                                          |
| --------------------- | ---------------------- | --------------------------------------------------- |
| **Maximum** (default) | GTCRN neural network   | Almost everything that isn't your voice             |
| **Lite**              | RNNoise neural network | Older or slower computers                           |
| **Basic**             | Speex DSP              | Steady hiss and hum                                 |

In our tests, Maximum removed about 34 dB of fan-like noise mixed with electrical hum. Lite and Basic
removed about 10 dB of the same noise.

## Using Calmic

1. Install Calmic. On Windows and macOS your computer asks for permission once, to add Calmic Microphone.
   On Linux, open Calmic and click **Create**.
2. Open Calmic and pick your real microphone. Calmic sends the clean voice to Calmic Input by itself.
3. In your meeting app, choose **Calmic Microphone** as the microphone:
   - Zoom: Settings → Audio → Microphone
   - Google Meet: ⋮ → Settings → Audio → Microphone
   - Microsoft Teams: Settings → Devices → Microphone
4. Optional: turn the meeting app's own noise suppression down to Low or Off, since Calmic is already
   doing that work.

A few other things worth knowing:

- Closing the window keeps Calmic running in the system tray.
- **Ctrl+Alt+N** (**⌘+Alt+N** on a Mac) turns noise removal on or off from any app.
- When noise removal is off, your voice still passes through unfiltered, so you are never muted by
  accident.
- Settings has a noise gate (complete silence while you aren't talking), output volume, a "hear
  yourself" monitor and an option to start at login.

## Run from source

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/19smabtahinoor/Calmic
cd Calmic
npm install
npm start
```

## Build the installers

Each installer has to be built on its own operating system.

```bash
npm run driver:win   # Windows audio driver (Visual Studio 2022 + WDK); see drivers/README.md
npm run dist:win     # -> release/Calmic-Setup.exe

npm run driver:mac   # macOS audio driver (Xcode)
npm run dist:mac     # -> release/Calmic.pkg

npm run dist:linux   # -> release/Calmic.AppImage and release/Calmic.deb
```

`npm run icon` regenerates the logo and tray icons from [scripts/make-icon.js](scripts/make-icon.js).

Upload the files from `release/` to a GitHub release. The website and the download links above always
point at the newest release.

## Website

The download site is the static page in [website/](website/), with no build step. It reads every
release from the GitHub API, so new versions appear on it without any changes to the site.

To put it online with [Vercel](https://vercel.com), import this repository as a new project and keep the
default settings. [vercel.json](vercel.json) tells Vercel to publish the `website` folder as it is and to
skip `npm install`. Vercel then redeploys on every push that changes `website/` or `vercel.json`, and
skips pushes that only touch the app.

To preview it locally, open `website/index.html` in a browser or run `npx serve website`.

## Project structure

```
src/main/main.js             Electron main process: window, tray, shortcut, permissions
src/main/preload.js          Bridge between the interface and the main process
src/main/calmicDriver.js     Installs and removes Calmic Microphone on Windows and macOS
src/main/linuxVirtualMic.js  Creates and removes the PulseAudio/PipeWire microphone on Linux
src/renderer/audioEngine.js  Audio pipeline: microphone → AI denoiser → noise gate → volume → output
src/renderer/renderer.js     Interface logic, device selection, setup guide
src/renderer/index.html      Interface
drivers/windows/             Windows kernel audio driver, install script, signing tools
drivers/macos/               macOS Core Audio driver (a configured BlackHole build)
build/                       Icons and the installer steps that add the driver
electron-builder.config.js   Installer settings (includes the drivers when they are built)
website/                     Download site, deployed to Vercel
scripts/make-icon.js         Draws the logo and tray icons
```

## Contributing

Bug reports and pull requests are welcome. Please [open an issue](https://github.com/19smabtahinoor/Calmic/issues)
for a bug, with your operating system and the meeting app you were using. For a larger change, open an
issue first so we can talk about the approach.

## Credits

- Noise removal models from [@sapphi-red/web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor) (MIT)
- The Windows driver is based on Microsoft's [SimpleAudioSample](https://github.com/microsoft/Windows-driver-samples) (MS-PL)
- The macOS driver is built from [BlackHole](https://github.com/ExistentialAudio/BlackHole) by Existential Audio (GPL-3.0)

## Licence

Calmic is released under the [MIT licence](LICENSE). The bundled drivers keep their own licences, listed
above. BlackHole is GPL-3.0, so the macOS driver can only be shipped once Calmic is relicensed under
GPL-3.0 or has a commercial licence from Existential Audio; see [drivers/README.md](drivers/README.md).

## Support Calmic

Calmic is free, with no ads and no tracking. If it makes your calls better, you can buy me a coffee.
It pays for driver signing and keeps Calmic free for everyone.

<a href="https://www.supportkori.com/smabtahinoor"><img alt="Buy me a coffee on SupportKori" src="https://img.shields.io/badge/Buy%20me%20a%20coffee-SupportKori-000000?style=for-the-badge&logo=buymeacoffee&logoColor=white" /></a>

---

<p align="center">
  Calmic is an <a href="https://www.ancode.space">AnCode</a> product.
</p>
