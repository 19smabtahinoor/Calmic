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
  <img src="website/app-screenshot.png" alt="The Calmic app removing background noise" width="760" />
</p>

Calmic cleans your microphone in real time. Fans, keyboard clicks, traffic, a barking dog, the air
conditioner: the people on your call hear your voice and not the room. It works with Zoom, Google Meet,
Microsoft Teams, Discord, Slack, WhatsApp Desktop, OBS and any other app that lets you pick a microphone.

After the noise is gone, Calmic can shape your voice like a broadcast microphone (equaliser, compressor,
de-esser) or change it completely with live voice effects. Everything runs on your computer. No audio is
uploaded anywhere, and there is no account to create.

Website: [calmic.ancode.space](https://calmic.ancode.space)

## Features

### Noise removal

- Three AI models: Maximum (GTCRN), Lite (RNNoise) and Basic (Speex)
- Noise gate for full silence between words
- Low cut filter (80, 120 or 160 Hz) for rumble, desk bumps and breath pops
- Mic gain from −12 to +18 dB

### Studio

- Six-band equaliser (80 Hz to 10 kHz). Drag the points on the curve or use the sliders; your live voice
  spectrum is drawn behind it
- Compressor with threshold, ratio, attack, release, makeup gain and a gain-reduction meter
- De-esser for harsh "s" and "sh" sounds
- Limiter that stops shouts from clipping
- Presets: Natural, Broadcast, Podcast, Warm and Clear

### Voice effects

- Twelve presets: Natural, Deep, Monster, Young, Chipmunk, Robot, Alien, Radio, Telephone, Megaphone, Cave
  and Concert hall
- Fine-tune pitch (±12 semitones), robot, distortion, echo, reverb and tone (full, radio, phone, megaphone)
- Preview with Hear yourself before the call does

### Everything else

- Live view of your mic against what the call hears, as levels or as a spectrum
- In and out meters, noise-removed and latency readouts
- Record five seconds and compare your raw mic with the processed voice
- Mute your mic from any app with **Ctrl+Alt+M** (**⌘+⌥+M** on a Mac)
- Runs in the tray and can start at login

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
Your microphone ──► Calmic (noise removal, studio, effects) ──► Calmic Input ──► Calmic Microphone ──► Zoom / Meet / Teams
```

| OS      | Where Calmic Microphone comes from                        | Name in your meeting app |
| ------- | --------------------------------------------------------- | ------------------------ |
| Windows | Calmic's own audio driver, installed by the installer     | `Calmic Microphone`      |
| macOS   | Calmic's own audio driver, installed by the `.pkg`        | `Calmic Microphone`      |
| Linux   | A PulseAudio/PipeWire device Calmic creates with one click | `Calmic_Microphone`      |

Until Microsoft has signed the Windows driver, Windows refuses to install it. Calmic checks this
without asking for admin rights and, when Calmic Microphone isn't available, the setup card walks
the user through the free [VB-Cable](https://vb-audio.com/Cable/) instead ("CABLE Input" → "CABLE
Output"). On macOS without the bundled driver it uses [BlackHole](https://existential.audio/blackhole/).
Once the signed driver is in `drivers/windows/package/`, new installs get Calmic Microphone.

Windows only loads kernel drivers that Microsoft has signed. `npm run driver:win` makes a
**test-signed** driver, which loads only on PCs in Windows test mode. `npm run dist:win` bundles the
Microsoft-signed driver from `drivers/windows/package/` when it's there, otherwise the test-signed
one (with a warning). Get the driver signed before publishing a release:
[drivers/README.md](drivers/README.md) explains the process.

### Noise removal modes

| Mode                  | Engine                 | Use it for                                          |
| --------------------- | ---------------------- | --------------------------------------------------- |
| **Maximum** (default) | GTCRN neural network   | Almost everything that isn't your voice             |
| **Lite**              | RNNoise neural network | Older or slower computers                           |
| **Basic**             | Speex DSP              | Steady hiss and hum                                 |

In our tests, Maximum removed about 34 dB of fan-like noise mixed with electrical hum. Lite and Basic
removed about 10 dB of the same noise.

## Using Calmic

1. Install Calmic, open it and follow the setup card. It installs Calmic Microphone where Windows
   accepts it; otherwise it walks you through the free VB-Cable (one download, then a restart).
   On Linux, click **Create**.
2. Pick your real microphone. Calmic sends the clean voice to the virtual device by itself.
3. In your meeting app, choose **Calmic Microphone** (or **CABLE Output** with VB-Cable) as the microphone:
   - Zoom: Settings → Audio → Microphone
   - Google Meet: ⋮ → Settings → Audio → Microphone
   - Microsoft Teams: Settings → Devices → Microphone
4. Optional: turn the meeting app's own noise suppression down to Low or Off, since Calmic is already
   doing that work.

The app has five pages:

| Page          | What it does                                                                  |
| ------------- | ----------------------------------------------------------------------------- |
| Overview      | On/off, live audio view, devices and quick switches                           |
| Noise removal | AI model, noise gate, low cut, mic gain and the five-second A/B test          |
| Studio        | Equaliser, compressor, de-esser, limiter, output volume and sound presets     |
| Voice effects | The twelve voice presets and their fine-tune controls                         |
| Settings      | Start at login, shortcuts, call setup guide and a reset for all sound settings |

Keyboard shortcuts:

| Shortcut                          | Action                         |
| --------------------------------- | ------------------------------ |
| **Ctrl+Alt+N** (**⌘+⌥+N** on Mac) | Noise removal on or off, from any app |
| **Ctrl+Alt+M** (**⌘+⌥+M** on Mac) | Mute or unmute your mic, from any app |
| **Ctrl+1** to **Ctrl+5**          | Switch pages inside Calmic     |

Closing the window keeps Calmic running in the system tray. When noise removal is off your voice still
goes through unfiltered, so you are never muted by accident. Voice effects are off until you turn them on,
and everyone in the call hears them live.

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

The installers are kept small: maximum compression, English-only Chromium language files, and
[scripts/after-pack.js](scripts/after-pack.js) leaves out the WebGPU shader compiler, which Calmic never
uses.

## Publishing a new version

1. Raise `version` in [package.json](package.json), for example to `1.2.0`.
2. Add the version at the top of [website/changelog.json](website/changelog.json) with its date, a short
   title and the list of changes. The website keeps every version in this file, so the version history
   stays complete even when GitHub can't be reached.
3. Build the installers (see above).
4. Publish the installers as a GitHub release. They never go into git: GitHub refuses files over 100 MB
   in a repository, while files attached to a release can be up to 2 GB. Either:
   - run `npm run publish:release` with a `GH_TOKEN` set (a token with "Contents: Read and write" on this
     repository). It creates the release `v1.2.0` with notes from `changelog.json` and uploads whatever
     installers are in `release/`. Run it again on the Mac and on Linux to add their installers; or
   - on GitHub, open Releases → Draft a new release, use the tag `v1.2.0`, and drag `Calmic-Setup.exe`,
     `Calmic.pkg`, `Calmic.AppImage` and `Calmic.deb` from `release/` into the files box.

The website and the download links at the top of this page pick up the newest release by themselves.

## Website

The download site is the static page in [website/](website/), with no build step. It lists every version
from [website/changelog.json](website/changelog.json) together with the matching GitHub release, so each
version shows what changed and its download files. If a version has no GitHub release yet, it is still
listed, marked "Coming soon".

To put it online with [Vercel](https://vercel.com), import this repository as a new project and keep the
default settings. [vercel.json](vercel.json) tells Vercel to publish the `website` folder as it is and to
skip `npm install`. Vercel then redeploys on every push that changes `website/` or `vercel.json`, and
skips pushes that only touch the app.

For a custom domain such as `calmic.ancode.space`, add the domain in the Vercel project's Domains settings,
then create the DNS record Vercel shows there (for a subdomain: a `CNAME` record from `calmic` to
`cname.vercel-dns.com`). Remove any older `A` record for the same name.

To preview it locally, run `npx serve website` (opening the file directly can't load `changelog.json`).

## Project structure

```
src/main/main.js             Electron main process: window, tray, shortcut, permissions
src/main/preload.js          Bridge between the interface and the main process
src/main/calmicDriver.js     Installs and removes Calmic Microphone on Windows and macOS
src/main/linuxVirtualMic.js  Creates and removes the PulseAudio/PipeWire microphone on Linux
src/renderer/audioEngine.js  Audio pipeline: mic → low cut → AI denoiser → gate → EQ → de-esser →
                             compressor → voice effects → limiter → volume → mute → virtual mic
src/renderer/dsp-worklet.js  Calmic's own audio processors: pitch shifter and de-esser
src/renderer/renderer.js     Interface logic, presets, meters, device selection, setup guide
src/renderer/index.html      Interface
drivers/windows/             Windows kernel audio driver, install script, signing tools
drivers/macos/               macOS Core Audio driver (a configured BlackHole build)
build/                       Icons and the installer steps that add the driver
electron-builder.config.js   Installer settings (includes the drivers when they are built)
website/                     Download site, deployed to Vercel
website/changelog.json       Every version and what changed in it
scripts/make-icon.js         Draws the logo and tray icons
scripts/after-pack.js        Removes unused Chromium files before the installer is built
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
