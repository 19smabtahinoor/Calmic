'use strict';

/**
 * Installs / removes the "Calmic Microphone" driver that ships with the app.
 *
 *   Windows: resources/driver/install-driver.ps1, run elevated (one UAC prompt)
 *   macOS:   Calmic.app/Contents/Resources/CalmicAudio.driver, copied to
 *            /Library/Audio/Plug-Ins/HAL with the administrator password prompt
 *
 * Linux needs no driver (see linuxVirtualMic.js).
 */

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const APP_ROOT = path.join(__dirname, '..', '..');
const MAC_HAL_DIR = '/Library/Audio/Plug-Ins/HAL';
const MAC_DRIVER_NAME = 'CalmicAudio.driver';

function firstExisting(paths) {
  return paths.find((p) => fs.existsSync(p)) || null;
}

/** install-driver.ps1 and the folder with CalmicAudio.inf/.sys/.cat (Windows). */
function windowsDriver() {
  const source = path.join(APP_ROOT, 'drivers', 'windows'); // running from source
  const candidates = [
    { script: path.join(process.resourcesPath, 'driver', 'install-driver.ps1'), dir: path.join(process.resourcesPath, 'driver', 'package') },
    { script: path.join(source, 'install-driver.ps1'), dir: path.join(source, 'package') },
    { script: path.join(source, 'install-driver.ps1'), dir: path.join(source, 'package-testsigned') },
  ];
  return candidates.find((c) => fs.existsSync(c.script) && fs.existsSync(path.join(c.dir, 'CalmicAudio.inf'))) || null;
}

/** The CalmicAudio.driver bundle inside the app (macOS). */
function macDriverBundle() {
  return firstExisting([
    path.join(process.resourcesPath, MAC_DRIVER_NAME),
    path.join(APP_ROOT, 'build', 'macos-driver', MAC_DRIVER_NAME),
  ]);
}

/**
 * Whether Windows trusts the bundled driver's signature, checked without admin rights. Until
 * Microsoft signs it (see drivers/README.md), only a PC in test mode trusts it; everyone else
 * gets the VB-Cable steps instead of an install button that can only fail.
 */
let windowsTrust = null;
function windowsDriverTrusted(driver) {
  if (!windowsTrust) {
    const catalog = path.join(driver.dir, 'CalmicAudio.cat');
    windowsTrust = run(powershellPath(), [
      '-NoProfile', '-NonInteractive', '-Command',
      `(Get-AuthenticodeSignature -LiteralPath ${psQuote(catalog)}).Status.ToString()`,
    ]).then(({ stdout }) => stdout.trim() === 'Valid');
  }
  return windowsTrust;
}

const powershellPath = () =>
  path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** Whether this copy of Calmic carries its own driver, and (Windows) whether it can be installed. */
async function info() {
  if (process.platform === 'win32') {
    const driver = windowsDriver();
    if (!driver) return { bundled: false, trusted: false };
    return { bundled: true, trusted: await windowsDriverTrusted(driver) };
  }
  if (process.platform === 'darwin') {
    return {
      bundled: Boolean(macDriverBundle()),
      trusted: true,
      installed: fs.existsSync(path.join(MAC_HAL_DIR, MAC_DRIVER_NAME)),
    };
  }
  return { bundled: false };
}

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 180000 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout, stderr });
    });
  });
}

/** Single-quoted PowerShell string. */
const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
/** Single-quoted shell string. */
const shQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

async function windowsAction(action) {
  const driver = windowsDriver();
  if (!driver) return { ok: false, error: 'This copy of Calmic does not include the Calmic Microphone driver.' };
  const powershell = powershellPath();

  // Start-Process -Verb RunAs shows the UAC prompt and returns the script's exit code.
  const inner = [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
    '-File', `"${driver.script}"`, '-Action', action, '-DriverDir', `"${driver.dir}"`,
  ].map(psQuote).join(',');
  const command =
    `try { $p = Start-Process -FilePath ${psQuote(powershell)} -ArgumentList ${inner} ` +
    `-Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode } catch { exit 1223 }`;

  const { code } = await run(powershell, ['-NoProfile', '-NonInteractive', '-Command', command]);
  const messages = {
    1223: 'Administrator permission was not given.',
    3: 'The driver files are missing from this copy of Calmic.',
    4: 'Calmic Microphone needs 64-bit Windows 10 (version 2004) or newer.',
    6: 'Windows blocked Calmic Microphone because the driver is not signed by Microsoft yet. Use the free VB-Cable for now.',
  };
  if (code === 0) return { ok: true };
  if (code === 5) return { ok: true, restart: true };
  if (code === 6) windowsTrust = Promise.resolve(false);
  return {
    ok: false,
    blocked: code === 6,
    error: messages[code] || `Driver setup failed (code ${code}). Details are in C:\\ProgramData\\Calmic\\driver-setup.log.`,
  };
}

async function macAction(action) {
  const target = path.join(MAC_HAL_DIR, MAC_DRIVER_NAME);
  let script;
  if (action === 'install') {
    const bundle = macDriverBundle();
    if (!bundle) return { ok: false, error: 'This copy of Calmic does not include the Calmic Microphone driver.' };
    script = [
      `mkdir -p ${shQuote(MAC_HAL_DIR)}`,
      `rm -rf ${shQuote(target)}`,
      `cp -R ${shQuote(bundle)} ${shQuote(MAC_HAL_DIR + '/')}`,
      `chown -R root:wheel ${shQuote(target)}`,
    ];
  } else {
    script = [`rm -rf ${shQuote(target)}`];
  }
  script.push('launchctl kickstart -k system/com.apple.audio.coreaudiod || killall -9 coreaudiod || true');
  const shell = script.join(' && ');
  const osa = `do shell script ${JSON.stringify(shell)} with administrator privileges`;
  const { code, stderr } = await run('/usr/bin/osascript', ['-e', osa]);
  if (code === 0) return { ok: true };
  if (/-128/.test(stderr)) return { ok: false, error: 'Administrator permission was not given.' };
  return { ok: false, error: (stderr || 'Driver setup failed.').trim() };
}

async function install() {
  if (process.platform === 'win32') return windowsAction('install');
  if (process.platform === 'darwin') return macAction('install');
  return { ok: false, error: 'Not needed on Linux.' };
}

async function uninstall() {
  if (process.platform === 'win32') return windowsAction('uninstall');
  if (process.platform === 'darwin') return macAction('uninstall');
  return { ok: false, error: 'Not needed on Linux.' };
}

module.exports = { info, install, uninstall };
