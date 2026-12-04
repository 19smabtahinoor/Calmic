# Calmic Microphone drivers

Calmic ships its own virtual audio cable, so users don't need VB-Cable or BlackHole:

```
Calmic app ──► "Calmic Input" ──(loopback)──► "Calmic Microphone" ──► Zoom / Meet / Teams
```

| OS      | Driver                                   | Source                          | Installed by |
| ------- | ---------------------------------------- | ------------------------------- | ------------ |
| Windows | `CalmicAudio.sys` kernel audio driver    | `windows/CalmicAudio` (Microsoft SimpleAudioSample, MS-PL) | NSIS installer (`build/installer.nsh`) and Calmic Settings |
| macOS   | `CalmicAudio.driver` Core Audio plug-in  | BlackHole v0.7.1 (GPL-3.0), configured by `macos/calmic-driver-config.h` | `.pkg` installer (`build/pkg-scripts/postinstall`) and Calmic Settings |
| Linux   | none needed                              | PulseAudio / PipeWire modules   | Calmic itself (`src/main/linuxVirtualMic.js`) |

`npm run dist:win` bundles the Microsoft-signed driver from `windows/package/`, or the test-signed one
from `windows/package-testsigned/` (with a warning) until the signed one exists, and stops if neither
has been built. There is no third-party fallback.

---

## Windows

### What was changed from Microsoft's sample

- `Source/Utilities/loopback.cpp`: a 1-second non-paged ring buffer with a spin lock. The render stream
  writes into it, and the capture stream reads from it (silence when nothing is playing). It keeps a 30 ms
  cushion against timer jitter and drops audio beyond 120 ms so latency never builds up.
- `Source/Main/minwavertstream.cpp`: render → loopback instead of saving to a file; capture ← loopback
  instead of a sine tone. Writing files to disk is disabled permanently (`adapter.cpp`).
- `Source/Filters/micarraywavtable.h`: microphone changed to 48 kHz, 16-bit stereo, the same format as the
  render endpoint, so audio is copied byte for byte.
- Endpoint names "Calmic Input" and "Calmic Microphone" (custom pin-name GUIDs registered in the INF).
- `Source/Main/CalmicAudio.inx`: Calmic names, Windows 10 2004+ and 11, no DRM signature attributes.

### 1. Build (Visual Studio 2022 + WDK)

Install Visual Studio 2022 with **Desktop development with C++**, then the matching
[Windows Driver Kit](https://learn.microsoft.com/windows-hardware/drivers/download-the-wdk).

```powershell
npm run driver:win          # = drivers\windows\build-driver.ps1
```

The result in `drivers/windows/package-testsigned/` is **test-signed**: it only loads on a machine in
test-signing mode.

### 2. Test on a virtual machine

Never test a new kernel driver on your main PC: a bug crashes the whole system. Use a Windows VM with
Secure Boot off. Without test mode, installing fails with error `0x800B0109` ("terminated in a root
certificate which is not trusted"), and Calmic says Windows blocked the driver.

In PowerShell opened with **Run as administrator**, on the test machine:

```powershell
# Turns on test mode and trusts the WDK test certificate (pauses BitLocker for one restart if needed)
powershell -ExecutionPolicy Bypass -File drivers\windows\test-mode.ps1 -Action on
# Restart, then:
powershell -ExecutionPolicy Bypass -File drivers\windows\install-driver.ps1 -Action install -DriverDir drivers\windows\package-testsigned
```

Or restart, then click **Install Calmic Microphone** in Calmic. `test-mode.ps1 -Action off` undoes it all.

Check that "Calmic Input" appears under Sound > Output and "Calmic Microphone" under Sound > Input, then
play a sound to Calmic Input and record it from Calmic Microphone (Voice Recorder or Audacity). Run
**Driver Verifier** (`verifier /standard /driver CalmicAudio.sys`) for a while, including stopping and
starting streams, sleep/resume, and removing the device:

```powershell
powershell -ExecutionPolicy Bypass -File drivers\windows\install-driver.ps1 -Action uninstall
```


### 3. Get it signed by Microsoft (required for real users)

Windows 10/11 only load kernel drivers signed by Microsoft. One-time setup:

1. Buy an **EV code-signing certificate** (DigiCert, Sectigo, SSL.com…; a few hundred dollars a year).
2. Register for the **Windows Hardware Developer Program** in
   [Partner Center](https://partner.microsoft.com/dashboard/hardware) with that certificate.

For each driver release:

```powershell
npm run driver:win
powershell -ExecutionPolicy Bypass -File drivers\windows\make-cab.ps1 -CertificateThumbprint <EV cert thumbprint>
```

3. In Partner Center: **Hardware > Submit new hardware**, upload `drivers/windows/CalmicAudio.cab`, and
   request the **Windows 10 / Windows 11 x64** signatures (attestation signing).
4. Download the signed package and copy `CalmicAudio.inf`, `CalmicAudio.sys` and `CalmicAudio.cat` into
   `drivers/windows/package/`. Commit these files.
5. `npm run dist:win`. The installer now installs Calmic Microphone automatically.

Attestation-signed drivers are accepted by Windows 10 and 11 desktop editions. Windows 11 S mode and
Windows Server need WHQL (HLK) testing instead.

### Installer behaviour

- The installer runs elevated (per-machine), installs the app, then runs
  `resources\driver\install-driver.ps1 -Action install`: it creates the `ROOT\CalmicAudio` device and
  installs the driver on it.
- If that fails, the app still installs and Settings offers **Install Calmic Microphone** again.
- Uninstalling removes the device and the driver package. Updates leave the driver in place.

---

## macOS

Build on a Mac with Xcode:

```bash
npm run driver:mac      # = drivers/macos/build-driver.sh -> build/macos-driver/CalmicAudio.driver
npm run dist:mac        # -> release/Calmic.pkg (installs the app and the driver)
```

The driver is BlackHole v0.7.1 built with `calmic-driver-config.h`: one input-only device
("Calmic Microphone") and one output-only device ("Calmic Input"), 48 / 44.1 kHz stereo, with Calmic's own
bundle ID and plug-in factory UUID so it never clashes with an installed BlackHole.

For release builds, sign and notarize with an Apple Developer ID ($99/year):

```bash
export CALMIC_MAC_SIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)"
npm run driver:mac
```

Without it, the driver is ad-hoc signed and macOS asks users to approve the installer in
System Settings > Privacy & Security.

### Licence

BlackHole is GPL-3.0, and Existential Audio requires
[a commercial licence](mailto:devinroth@existential.audio) for any project that is not GPL-3.0.
Calmic must either be released under GPL-3.0 or obtain that licence before shipping the macOS driver.
