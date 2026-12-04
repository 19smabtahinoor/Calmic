<p align="center">
  <img src="build/icon.png" alt="Calmic logo" width="112" height="112" />
</p>

<h1 align="center">Calmic</h1>

<p align="center">
  AI background noise removal for every meeting app.<br />
  Free and open source. Current version: <b>v1.2.0</b> for Windows.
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
| Windows  | [Calmic-Setup.exe](https://github.com/19smabtahinoor/Calmic/releases/latest/download/Calmic-Setup.exe) (v1.2.0, about 101 MB) | Windows 10 (version 2004) or 11, 64-bit |
| macOS    | Not published yet. [Build it from source](#build-the-installers) on a Mac | macOS 12 or later, Apple silicon or Intel |
| Linux    | Not published yet. [Build it from source](#build-the-installers) on Linux | x64, PulseAudio or PipeWire |

Every version, with what changed in it, is listed on the [website](https://calmic.ancode.space/#versions)
and the [releases page](https://github.com/19smabtahinoor/Calmic/releases).

## How it works

An app can't change which microphone Zoom or Meet listens to. So Calmic sends your cleaned-up voice
into a virtual microphone, and you choose that microphone in your meeting app once. From then on every
call goes through Calmic.

```
Your microphone ──► Calmic (noise removal, studio, effects) ──► virtual cable ──► Zoom / Meet / Teams
```

Which virtual microphone you get depends on your system:

| OS      | Virtual microphone today                                   | Calmic sends to   | Choose in your meeting app |
| ------- | ---------------------------------------------------------- | ----------------- | -------------------------- |
| Windows | The free [VB-Cable](https://vb-audio.com/Cable/); the app shows the steps | `CABLE Input`     | `CABLE Output`             |
| Windows, later | Calmic's own driver, installed with one click        | `Calmic Input`    | `Calmic Microphone`        |
| macOS   | The free [BlackHole 2ch](https://existential.audio/blackhole/); the app shows the steps | `BlackHole 2ch`   | `BlackHole 2ch`            |
| Linux   | A PulseAudio/PipeWire device Calmic creates with one click | `Calmic_Input`    | `Calmic_Microphone`        |

### Calmic Microphone: status

Calmic has its own Windows audio driver, **Calmic Microphone** ([drivers/windows/](drivers/windows/)).
It builds, and its INF passes Microsoft's signing checks, but Windows 10 and 11 only load kernel
drivers that Microsoft has signed, and this one isn't signed yet. So today:

- When Calmic starts, it checks (without admin rights) whether Windows trusts the bundled driver. On
  ordinary PCs it doesn't, so the setup card shows the VB-Cable steps instead of an install button
  that could only fail. The installer skips the driver quietly in the same case.
- Once the Microsoft-signed driver is in `drivers/windows/package/` and the installer is rebuilt, the
  same check passes and new installs get the one-click **Install Calmic Microphone**. Nothing else in
  the app has to change.

Getting it signed needs an EV code-signing certificate and a Microsoft Partner Center hardware
account; [drivers/README.md](drivers/README.md) walks through it, and through testing the test-signed
driver in a virtual machine.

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

1. Raise `version` in [package.json](package.json), for example from `1.2.0` to `1.3.0`.
2. Add the version at the top of [website/changelog.json](website/changelog.json) with its date, a short
   title and the list of changes. The website keeps every version in this file, so the version history
   stays complete even when GitHub can't be reached.
3. Build the installers (see above).
4. Publish the installers as a GitHub release. They never go into git: GitHub refuses files over 100 MB
   in a repository, while files attached to a release can be up to 2 GB. Either:
   - run `npm run publish:release` with a `GH_TOKEN` set (a token with "Contents: Read and write" on this
     repository). It creates the release `v1.3.0` with notes from `changelog.json` and uploads whatever
     installers are in `release/`. Run it again on the Mac and on Linux to add their installers; or
   - on GitHub, open Releases → Draft a new release, use the tag `v1.3.0`, and drag `Calmic-Setup.exe`
     (and `Calmic.pkg`, `Calmic.AppImage`, `Calmic.deb` once they are built) from `release/` into the files box.
   - To fix a release that's already out, edit it on GitHub, delete the old `Calmic-Setup.exe` and drag in
     the new one, or run `npm run publish:release` again: it replaces files that have the same name.

The website and the download links at the top of this page pick up the newest release by themselves.

## Website

The download site is the static page in [website/](website/), with no build step. It lists every version
from [website/changelog.json](website/changelog.json) together with the matching GitHub release, so each
version shows what changed and its download files. A version newer than the latest release is marked
"Coming soon"; an older one without a release says "No installers published for this version".

The page shows the current version (for example "v1.2.0 is out") from the latest GitHub release. When
GitHub's API can't be reached or is rate-limited (60 requests an hour per visitor), it falls back to the
newest version in `changelog.json`, and the Windows button still downloads the latest
`Calmic-Setup.exe` directly.

To put it online with [Vercel](https://vercel.com), import this repository as a new project and keep the
default settings. [vercel.json](vercel.json) tells Vercel to publish the `website` folder as it is and to
skip `npm install`. Vercel then redeploys on every push that changes `website/` or `vercel.json`, and
skips pushes that only touch the app.

For a custom domain such as `calmic.ancode.space`, add the domain in the Vercel project's Domains settings,
then create the DNS record Vercel shows there (for a subdomain: a `CNAME` record from `calmic` to
`cname.vercel-dns.com`). Remove any older `A` record for the same name.

To preview it locally, run `npx serve website` (opening the file directly can't load `changelog.json`).

If a push doesn't show up on the live site, open the Vercel project → **Deployments**. A deployment
marked Error, Canceled or Ignored can be redeployed from there. If the push isn't listed at all, check
**Settings → Git**: the connected repository must be `19smabtahinoor/Calmic` (renaming a repository can
break the connection) and the production branch `master`.

## Troubleshooting

| Problem | What to do |
| ------- | ---------- |
| "No microphone found" | Plug in a microphone, or check that Windows shows it under Settings → System → Sound → Input. Calmic picks it up as soon as it appears. |
| "Windows blocked Calmic Microphone" | The driver isn't signed by Microsoft yet (see [Calmic Microphone: status](#calmic-microphone-status)). Use the VB-Cable steps in the setup card. |
| "Driver setup failed (code N)" | Details are in `C:\ProgramData\Calmic\driver-setup.log`. Please attach it to an issue. |
| The call still hears noise | Check that the meeting app's microphone is `CABLE Output` (or `Calmic Microphone`), not your real mic. |
| `npm run driver:win` says "Access is denied." | Some security settings stop npm's `cmd.exe` from starting PowerShell; the script now starts it from Node. Update to the latest code and run it again. |

## Project structure

```
src/main/main.js             Electron main process: window, tray, shortcut, permissions
src/main/preload.js          Bridge between the interface and the main process
src/main/calmicDriver.js     Checks, installs and removes Calmic Microphone on Windows and macOS
src/main/linuxVirtualMic.js  Creates and removes the PulseAudio/PipeWire microphone on Linux
src/renderer/audioEngine.js  Audio pipeline: mic → low cut → AI denoiser → gate → EQ → de-esser →
                             compressor → voice effects → limiter → volume → mute → virtual mic
src/renderer/dsp-worklet.js  Calmic's own audio processors: pitch shifter and de-esser
src/renderer/renderer.js     Interface logic, presets, meters, device selection, setup guide
                             (Calmic Microphone, or VB-Cable / BlackHole when it isn't available)
src/renderer/index.html      Interface
drivers/windows/             Windows kernel audio driver, install script, signing tools,
                             test-mode.ps1 for testing the test-signed driver
drivers/macos/               macOS Core Audio driver (a configured BlackHole build)
build/                       Icons and the installer steps that add the driver
electron-builder.config.js   Installer settings (includes the drivers when they are built)
website/                     Download site, deployed to Vercel
website/changelog.json       Every version and what changed in it
scripts/make-icon.js         Draws the logo and tray icons
scripts/after-pack.js        Removes unused Chromium files before the installer is built
scripts/publish-release.js   Creates or updates the GitHub release and uploads the installers
scripts/run-ps.js            Starts the PowerShell build scripts from Node (npm run driver:win)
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
