'use strict';

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  shell,
  session,
  protocol,
  net,
  nativeImage,
  globalShortcut,
  systemPreferences,
} = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const linuxVirtualMic = require('./linuxVirtualMic');
const calmicDriver = require('./calmicDriver');

const APP_ROOT = path.join(__dirname, '..', '..');
const BUILD_DIR = path.join(APP_ROOT, 'build');
const ICON_PATH = path.join(BUILD_DIR, 'icon.png');
const APP_NAME = 'Calmic';
const TOGGLE_SHORTCUT = 'CommandOrControl+Alt+N';
const MUTE_SHORTCUT = 'CommandOrControl+Alt+M';

// Links the renderer is allowed to open in the system browser.
const ALLOWED_EXTERNAL = new Set([
  'https://vb-audio.com/Cable/',
  'https://existential.audio/blackhole/',
  'https://github.com/19smabtahinoor/Calmic',
  'https://www.supportkori.com/smabtahinoor',
  'https://www.ancode.space',
]);

// Audio must keep flowing even when the window is hidden in the tray and
// the AudioContext must be able to start without a click (auto-start).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

// A privileged custom scheme lets the renderer load ES modules, AudioWorklets
// and .wasm files reliably on every OS (file:// is too restricted for this).
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

let mainWindow = null;
let tray = null;
let isQuitting = false;
let audioState = { enabled: false, running: false, muted: false };

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

function registerAppProtocol() {
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const filePath = path.normalize(path.join(APP_ROOT, decodeURIComponent(pathname)));
    if (!filePath.startsWith(APP_ROOT + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });
}

function setupPermissions() {
  const allowed = new Set(['media', 'speaker-selection', 'audioCapture']);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(allowed.has(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 960,
    height: 640,
    minWidth: 820,
    minHeight: 560,
    show: false,
    title: APP_NAME,
    icon: ICON_PATH,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    // Frameless look: our own black header, with the system window buttons on top.
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 14, y: 13 } }
      : { titleBarOverlay: { color: '#000000', symbolColor: '#ffffff', height: 40 } }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.loadURL('app://bundle/src/renderer/index.html');

  if (!app.isPackaged) {
    mainWindow.webContents.on('console-message', (e) => {
      console.log(`[renderer:${e.level}] ${e.message}`);
    });
  }

  const startHidden = process.argv.includes('--hidden');
  mainWindow.once('ready-to-show', () => {
    if (!startHidden) mainWindow.show();
  });

  // Closing the window keeps noise removal running in the tray.
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  // Never navigate away or open new windows from the app page.
  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function trayImage(on) {
  if (process.platform === 'darwin') {
    // Template images follow the light/dark menu bar automatically.
    const img = nativeImage.createFromPath(
      path.join(BUILD_DIR, on ? 'trayOnTemplate.png' : 'trayOffTemplate.png'),
    );
    img.setTemplateImage(true);
    return img;
  }
  const img = nativeImage.createFromPath(path.join(BUILD_DIR, on ? 'tray-on.png' : 'tray-off.png'));
  return img.isEmpty() ? img : img.resize({ width: 16, height: 16, quality: 'best' });
}

function createTray() {
  tray = new Tray(trayImage(false));
  tray.on('click', () => showWindow());
  updateTray();
}

function updateTray() {
  if (!tray) return;
  const on = audioState.enabled && audioState.running;
  tray.setImage(trayImage(on));
  const muted = audioState.muted;
  tray.setToolTip(
    muted ? `${APP_NAME}: microphone muted` : on ? `${APP_NAME}: noise removal on` : `${APP_NAME}: noise removal off`,
  );
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: on ? 'Noise removal is on' : 'Noise removal is off', enabled: false },
      { type: 'separator' },
      {
        label: on ? 'Turn noise removal off' : 'Turn noise removal on',
        accelerator: TOGGLE_SHORTCUT,
        click: () => sendToggle(),
      },
      {
        label: muted ? 'Unmute microphone' : 'Mute microphone',
        accelerator: MUTE_SHORTCUT,
        click: () => sendMute(),
      },
      { label: `Open ${APP_NAME}`, click: () => showWindow() },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function sendToggle() {
  if (mainWindow) mainWindow.webContents.send('audio:toggle');
}

function sendMute() {
  if (mainWindow) mainWindow.webContents.send('audio:mute');
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    platform: process.platform,
    version: app.getVersion(),
    shortcut: TOGGLE_SHORTCUT,
    muteShortcut: MUTE_SHORTCUT,
    openAtLogin: app.getLoginItemSettings().openAtLogin,
  }));

  ipcMain.handle('app:open-external', (_e, url) => {
    if (ALLOWED_EXTERNAL.has(url)) shell.openExternal(url);
  });

  ipcMain.handle('app:set-open-at-login', (_e, enabled) => {
    if (process.platform === 'linux') return false; // handled by desktop environment
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled), args: ['--hidden'] });
    return app.getLoginItemSettings().openAtLogin;
  });

  ipcMain.handle('app:request-mic-access', async () => {
    if (process.platform !== 'darwin') return true;
    const status = systemPreferences.getMediaAccessStatus('microphone');
    if (status === 'granted') return true;
    return systemPreferences.askForMediaAccess('microphone');
  });

  ipcMain.on('audio:state', (_e, state) => {
    audioState = { enabled: Boolean(state.enabled), running: Boolean(state.running), muted: Boolean(state.muted) };
    updateTray();
  });

  ipcMain.handle('driver:info', () => calmicDriver.info());
  ipcMain.handle('driver:install', () => calmicDriver.install());
  ipcMain.handle('driver:uninstall', () => calmicDriver.uninstall());

  ipcMain.handle('linux:virtual-mic-status', () => linuxVirtualMic.status());
  ipcMain.handle('linux:virtual-mic-create', () => linuxVirtualMic.create());
  ipcMain.handle('linux:virtual-mic-remove', () => linuxVirtualMic.remove());
}

app.whenReady().then(() => {
  registerAppProtocol();
  setupPermissions();
  registerIpc();
  createWindow();
  createTray();
  globalShortcut.register(TOGGLE_SHORTCUT, sendToggle);
  globalShortcut.register(MUTE_SHORTCUT, sendMute);
});

app.on('activate', () => showWindow());

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  linuxVirtualMic.removeSync();
});

// The app lives in the tray, so closing every window must not quit it.
app.on('window-all-closed', () => {});
