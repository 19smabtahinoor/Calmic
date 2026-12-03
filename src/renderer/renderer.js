import { AudioEngine } from './audioEngine.js';

const api = window.calmic;
const engine = new AudioEngine();
const $ = (id) => document.getElementById(id);

const STORAGE_KEY = 'calmic.settings';

// Calmic's own virtual cable: "Calmic Input" (Windows/macOS) or "Calmic_Input" (Linux).
const CALMIC_OUTPUT = /Calmic[ _]Input/i;
// Output devices we can write clean audio into.
const VIRTUAL_OUTPUT = /CABLE Input|VB-Audio|BlackHole|Calmic|VoiceMeeter|Loopback|Soundflower/i;
// Virtual "microphones": never capture these, it would loop our own output back in.
const VIRTUAL_INPUT = /CABLE Output|VB-Audio|BlackHole|Calmic|VoiceMeeter|Loopback|Soundflower|Monitor of/i;

const ENGINE_NOTES = {
  gtcrn: 'Neural network. Removes the most noise, including voices and music in the background.',
  rnnoise: 'Lighter neural network for older computers. Removes fans, hum and most typing.',
  speex: 'Classic filter for steady hiss and hum. Uses almost no CPU.',
};

const DEFAULTS = {
  inputId: 'default',
  outputId: '',
  engine: 'gtcrn',
  enabled: true,
  gate: false,
  gateThreshold: -50,
  gain: 1,
  monitor: false,
};

let settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
let info = { platform: 'win32', shortcut: '' };
let driver = { bundled: false };
let driverBusy = '';
let outputs = [];
let inputs = [];
let busy = false;

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

function showError(message) {
  const el = $('error');
  el.hidden = !message;
  el.textContent = message || '';
}

/** The name the meeting app shows for the microphone that carries our audio. */
function meetingMicName(outputLabel) {
  if (!outputLabel) return '';
  if (/CABLE Input/i.test(outputLabel)) return 'CABLE Output';
  if (/Calmic/i.test(outputLabel)) return info.platform === 'linux' ? 'Calmic_Microphone' : 'Calmic Microphone';
  if (/BlackHole/i.test(outputLabel)) return outputLabel.replace(/\s*\(.*\)$/, '');
  return outputLabel.replace(/Input/i, 'Output');
}

const currentOutputLabel = () => outputs.find((d) => d.deviceId === settings.outputId)?.label || '';
const hasVirtualDevice = () => outputs.some((d) => VIRTUAL_OUTPUT.test(d.label));
const hasCalmicDevice = () => outputs.some((d) => CALMIC_OUTPUT.test(d.label));
// Calmic's own device first, then other virtual cables, then speakers.
const outputRank = (d) => (CALMIC_OUTPUT.test(d.label) ? 2 : VIRTUAL_OUTPUT.test(d.label) ? 1 : 0);
const isConfigured = () => Boolean(settings.outputId) && VIRTUAL_OUTPUT.test(currentOutputLabel());

// ---------------------------------------------------------------- devices

async function unlockDeviceLabels() {
  await api.requestMicAccess();
  // Labels stay hidden until mic permission has been granted once.
  const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
  tmp.getTracks().forEach((t) => t.stop());
}

const cleanLabel = (label) => label.replace(/^(Default|Communications) - /, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '');

async function refreshDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  inputs = devices.filter((d) => d.kind === 'audioinput' && !VIRTUAL_INPUT.test(d.label));
  outputs = devices
    .filter((d) => d.kind === 'audiooutput')
    .sort((a, b) => outputRank(b) - outputRank(a));

  // Keep the choices valid when devices are unplugged.
  if (!inputs.some((d) => d.deviceId === settings.inputId)) {
    settings.inputId = inputs[0]?.deviceId || 'default';
  }
  if (!outputs.some((d) => d.deviceId === settings.outputId)) {
    settings.outputId = outputs.find((d) => VIRTUAL_OUTPUT.test(d.label))?.deviceId || '';
  }

  fillSelect(
    $('inputSelect'),
    inputs.map((d) => ({
      deviceId: d.deviceId,
      label: d.deviceId === 'default' ? `Default: ${cleanLabel(d.label)}` : cleanLabel(d.label),
    })),
    settings.inputId,
    'No microphone found',
  );
  fillSelect(
    $('outputSelect'),
    outputs.map((d) => ({
      deviceId: d.deviceId,
      label: VIRTUAL_OUTPUT.test(d.label) ? cleanLabel(d.label) : `${cleanLabel(d.label)} (speakers)`,
    })),
    settings.outputId,
    'No output found',
    'Choose a virtual device',
  );
  save();
  renderVirtualHint();
  renderSetup();
}

function fillSelect(select, devices, selectedId, emptyText, placeholder) {
  select.innerHTML = '';
  if (placeholder) select.append(new Option(placeholder, ''));
  if (!devices.length && !placeholder) select.append(new Option(emptyText, ''));
  for (const d of devices) select.append(new Option(d.label || 'Unnamed device', d.deviceId));
  select.value = devices.length ? selectedId || '' : '';
  if (select.selectedIndex < 0) select.selectedIndex = 0;
  select.title = select.selectedOptions[0]?.text || '';
}

function renderVirtualHint() {
  const hint = $('virtualHint');
  hint.className = 'row-note';
  hint.textContent = '';
  if (!settings.outputId) return;
  if (!VIRTUAL_OUTPUT.test(currentOutputLabel())) {
    hint.classList.add('warn');
    hint.textContent = 'These are speakers. Call apps can only hear a virtual device.';
    return;
  }
  hint.append('In Zoom, Meet or Teams, choose ');
  const b = document.createElement('b');
  b.textContent = meetingMicName(currentOutputLabel());
  hint.append(b, ' as the microphone.');
}

// ---------------------------------------------------------------- setup guide

function driverInfo() {
  if (info.platform === 'darwin') {
    return {
      name: 'BlackHole 2ch',
      url: 'https://existential.audio/blackhole/',
      extra: 'Or run <code>brew install blackhole-2ch</code> in Terminal.',
      sendTo: 'BlackHole 2ch',
      mic: 'BlackHole 2ch',
    };
  }
  return {
    name: 'VB-Cable',
    url: 'https://vb-audio.com/Cable/',
    extra: 'Unzip it, right-click <code>VBCABLE_Setup_x64.exe</code>, choose Run as administrator, then restart.',
    sendTo: 'CABLE Input',
    mic: 'CABLE Output',
  };
}

function guideHtml() {
  const where = '<small>Zoom: Settings, Audio. Meet: Settings, Audio. Teams: Settings, Devices.</small>';
  if (info.platform === 'linux') {
    return `
      <ol class="steps">
        <li>Create the virtual microphone. No driver needed.<br/>
          <button class="btn" data-action="linux-create">Create</button><button class="btn ghost" data-action="linux-remove">Remove</button>
          <small data-linux-status></small></li>
        <li>Send to <code>Calmic_Input</code>.</li>
        <li>In your call app, choose <code>Calmic_Microphone</code> as the microphone.${where}</li>
      </ol>`;
  }
  // Calmic's own microphone: installed, or shipped with this copy and ready to install.
  if (hasCalmicDevice() || driver.bundled) {
    const ready = hasCalmicDevice();
    const permission = info.platform === 'darwin' ? 'your Mac password' : 'permission';
    const status = driverBusy
      ? `<small>${driverBusy}</small>`
      : `<small>${ready ? '' : `Your computer asks for ${permission} once.`}</small>`;
    const buttons = ready
      ? driver.bundled
        ? `<button class="btn ghost" data-action="driver-install">Reinstall</button><button class="btn ghost" data-action="driver-uninstall">Remove</button>`
        : ''
      : `<button class="btn" data-action="driver-install">Install Calmic Microphone</button>`;
    return `
      <ol class="steps">
        <li>${ready ? '<b>Calmic Microphone</b> is installed.' : 'Install <b>Calmic Microphone</b>, one time only.'}
          ${buttons ? `<br/>${buttons}` : ''}${status}</li>
        <li>Send to <code>Calmic Input</code>.${ready ? ' Calmic picks it for you.' : ''}</li>
        <li>In your call app, choose <code>Calmic Microphone</code> as the microphone.${where}</li>
      </ol>`;
  }

  // Builds without the bundled driver: a free third-party virtual cable.
  const d = driverInfo();
  const installed = hasVirtualDevice();
  return `
    <ol class="steps">
      <li>${installed ? `<b>${d.name}</b> is installed.` : `Install the free <b>${d.name}</b> driver, one time only.`}
        ${installed ? '' : `<br/><button class="btn" data-action="driver">Download ${d.name}</button><small>${d.extra}</small>`}</li>
      <li>Send to <code>${d.sendTo}</code>.</li>
      <li>In your call app, choose <code>${d.mic}</code> as the microphone.${where}</li>
    </ol>`;
}

function renderSetup() {
  // Inline card on the home screen until a virtual device is in use.
  $('setupCard').hidden = isConfigured();
  $('setupBody').innerHTML = guideHtml();
  $('guideBody').innerHTML = guideHtml();
  if (info.platform === 'linux') api.linux.status().then(renderLinuxStatus);
}

function renderLinuxStatus(s) {
  for (const el of document.querySelectorAll('[data-linux-status]')) {
    if (!s.supported) el.textContent = s.error || 'PulseAudio or PipeWire (pactl) was not found.';
    else el.textContent = s.active ? 'Virtual microphone is ready.' : 'Not created yet.';
  }
}

async function driverAction(action) {
  if (driverBusy) return;
  const installing = action === 'driver-install';
  driverBusy = installing ? 'Installing Calmic Microphone…' : 'Removing Calmic Microphone…';
  renderSetup();
  showError('');
  const result = await (installing ? api.driver.install() : api.driver.uninstall());
  driverBusy = '';
  if (!result.ok) {
    showError(result.error);
  } else if (result.restart) {
    showError('Calmic Microphone is installed. Restart your computer to finish.');
  }
  driver = await api.driver.info();

  // The new devices can take a moment to appear.
  for (let i = 0; i < 10; i++) {
    await refreshDevices();
    if (installing ? hasCalmicDevice() : !hasCalmicDevice()) break;
    await new Promise((r) => setTimeout(r, 700));
  }
  if (installing && hasCalmicDevice()) {
    const calmic = outputs.find((d) => CALMIC_OUTPUT.test(d.label));
    if (settings.outputId !== calmic.deviceId) {
      settings.outputId = calmic.deviceId;
      save();
      await refreshDevices();
      if (engine.running) await withBusy(() => engine.update({ outputId: settings.outputId }));
    }
  }
  renderSetup();
  await ensureRunning();
}

async function onGuideAction(action) {
  if (action === 'driver') return api.openExternal(driverInfo().url);
  if (action === 'driver-install' || action === 'driver-uninstall') return driverAction(action);
  const result = await api.linux[action === 'linux-create' ? 'create' : 'remove']();
  if (!result.ok) showError(result.error);
  renderLinuxStatus(await api.linux.status());
  await refreshDevices();
  await ensureRunning();
}

// ---------------------------------------------------------------- engine control

async function ensureRunning() {
  if (!settings.outputId) {
    await engine.stop();
    renderStatus();
    return;
  }
  if (engine.running) return;
  await withBusy(() => engine.start(settings));
}

async function withBusy(fn) {
  busy = true;
  $('power').classList.add('busy');
  try {
    showError('');
    await fn();
  } catch (err) {
    console.error(err);
    showError(friendlyError(err));
  } finally {
    busy = false;
    $('power').classList.remove('busy');
    renderStatus();
  }
}

function friendlyError(err) {
  if (err?.name === 'NotAllowedError') {
    return 'Microphone access is blocked. Allow Calmic in your system privacy settings, then restart it.';
  }
  if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') {
    return 'No microphone found. Plug one in and Calmic will pick it up automatically.';
  }
  return err?.message || String(err);
}

async function applySetting(partial) {
  Object.assign(settings, partial);
  save();
  if (engine.running) await withBusy(() => engine.update(partial));
  else await ensureRunning();
  renderControls();
}

async function togglePower() {
  if (busy) return;
  if (!settings.outputId) {
    $('outputSelect').focus();
    return;
  }
  await applySetting({ enabled: !settings.enabled });
}

function renderStatus() {
  const on = settings.enabled && engine.running;
  const power = $('power');
  power.setAttribute('aria-pressed', String(on));
  power.classList.toggle('disabled', !settings.outputId);
  const title = $('statusTitle');
  const text = $('statusText');

  if (!settings.outputId) {
    title.textContent = 'Finish setup';
    text.textContent = 'Calmic needs a virtual microphone to send your voice to.';
  } else if (!engine.running) {
    title.textContent = inputs.length ? 'Paused' : 'No microphone';
    text.textContent = inputs.length ? 'Pick another device below.' : 'Plug one in to start.';
  } else if (on) {
    title.textContent = 'Noise removal on';
    text.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = meetingMicName(currentOutputLabel());
    text.append('Calls hear you through ', b, '.');
  } else {
    title.textContent = 'Noise removal off';
    text.textContent = 'Your voice goes through unfiltered.';
  }
  api.reportState({ enabled: settings.enabled, running: engine.running });
}

function setFill(input) {
  const pct = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

function renderControls() {
  for (const btn of $('engine').querySelectorAll('button')) {
    btn.setAttribute('aria-checked', String(btn.dataset.value === settings.engine));
  }
  $('engineNote').textContent = ENGINE_NOTES[settings.engine];
  $('gateToggle').checked = settings.gate;
  $('gateThreshold').value = settings.gateThreshold;
  $('gateThreshold').disabled = !settings.gate;
  $('gateRow').classList.toggle('disabled', !settings.gate);
  $('gateValue').textContent = `${settings.gateThreshold} dB`;
  $('gain').value = settings.gain;
  $('gainValue').textContent = `${Math.round(settings.gain * 100)}%`;
  $('monitorToggle').checked = settings.monitor;
  setFill($('gateThreshold'));
  setFill($('gain'));
  renderStatus();
}

// ---------------------------------------------------------------- live scope

const scope = $('scope');
const sctx = scope.getContext('2d');
const COL = 3;
const COL_GAP = 2;
const STEP_MS = 45;
let history = [];
let lastStep = 0;
let reduction = null;
let activeSince = null;

function toUnit(level) {
  // -60 dB .. 0 dB mapped to 0..1, so quiet room noise is still visible.
  const db = 20 * Math.log10(Math.max(level, 1e-6));
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

function resizeScope() {
  const dpr = window.devicePixelRatio || 1;
  scope.width = Math.round(scope.clientWidth * dpr);
  scope.height = Math.round(scope.clientHeight * dpr);
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
new ResizeObserver(resizeScope).observe(scope);

function drawScope(now) {
  const running = engine.running;
  const lv = running ? engine.levels() : null;

  if (now - lastStep >= STEP_MS) {
    lastStep = now;
    history.push(lv ? { raw: toUnit(lv.input), clean: toUnit(lv.output) } : { raw: 0, clean: 0 });
    const max = Math.ceil(scope.clientWidth / (COL + COL_GAP)) + 1;
    if (history.length > max) history = history.slice(-max);
  }

  // "Noise removed" readout: how much quieter the output is than the mic, smoothed.
  // Skip the first moments after starting, while the model is still loading.
  if (!lv || !settings.enabled) activeSince = null;
  else if (activeSince == null) activeSince = now;
  const warmedUp = activeSince != null && now - activeSince > 1500;
  if (lv && settings.enabled && warmedUp && lv.inputRms > 1e-4) {
    // Capped: while the model is still loading the output is pure silence.
    const db = Math.min(45, 20 * Math.log10(lv.inputRms / Math.max(lv.outputRms, 1e-6)));
    reduction = reduction == null ? db : reduction * 0.97 + db * 0.03;
  } else if (!lv || !settings.enabled) {
    reduction = null;
  }
  $('reduction').textContent = reduction == null ? '–' : `${Math.max(0, Math.round(reduction))} dB`;
  $('reductionLabel').textContent = !lv ? 'not running' : settings.enabled ? 'noise removed' : 'filter off';

  const w = scope.clientWidth;
  const h = scope.clientHeight;
  const mid = h / 2;
  const maxH = h * 0.44;
  sctx.clearRect(0, 0, w, h);

  // Columns scroll from right to left, newest at the right edge.
  for (let i = 0; i < history.length; i++) {
    const x = w - (history.length - i) * (COL + COL_GAP);
    if (x + COL < 0) continue;
    const { raw, clean } = history[i];
    const rh = Math.max(raw * maxH, 0.75);
    sctx.fillStyle = '#3a3a3a';
    sctx.fillRect(x, mid - rh, COL, rh * 2);
    if (clean > 0.02) {
      const ch = clean * maxH;
      sctx.fillStyle = '#ffffff';
      sctx.fillRect(x, mid - ch, COL, ch * 2);
    }
  }
  requestAnimationFrame(drawScope);
}

// ---------------------------------------------------------------- settings panel

function setPanel(open) {
  const panel = $('settings');
  const scrim = $('scrim');
  panel.classList.toggle('open', open);
  panel.toggleAttribute('inert', !open);
  panel.setAttribute('aria-hidden', String(!open));
  if (open) {
    scrim.hidden = false;
    requestAnimationFrame(() => scrim.classList.add('open'));
    $('closeSettings').focus();
  } else {
    scrim.classList.remove('open');
    setTimeout(() => (scrim.hidden = true), 220);
    $('openSettings').focus();
  }
}

// ---------------------------------------------------------------- wiring

function bindEvents() {
  $('power').onclick = togglePower;
  api.onToggle(togglePower);

  $('engine').onclick = (e) => {
    const btn = e.target.closest('button');
    if (btn && btn.dataset.value !== settings.engine) applySetting({ engine: btn.dataset.value });
  };
  $('inputSelect').onchange = (e) => {
    e.target.title = e.target.selectedOptions[0]?.text || '';
    applySetting({ inputId: e.target.value });
  };
  $('outputSelect').onchange = async (e) => {
    e.target.title = e.target.selectedOptions[0]?.text || '';
    settings.outputId = e.target.value;
    save();
    renderVirtualHint();
    renderSetup();
    if (!settings.outputId) return ensureRunning();
    if (engine.running) await withBusy(() => engine.update({ outputId: settings.outputId }));
    else await ensureRunning();
  };

  $('gateToggle').onchange = (e) => applySetting({ gate: e.target.checked });
  $('gateThreshold').oninput = (e) => {
    $('gateValue').textContent = `${e.target.value} dB`;
    setFill(e.target);
  };
  $('gateThreshold').onchange = (e) => applySetting({ gateThreshold: Number(e.target.value) });
  $('gain').oninput = (e) => {
    $('gainValue').textContent = `${Math.round(e.target.value * 100)}%`;
    setFill(e.target);
    applySetting({ gain: Number(e.target.value) });
  };
  $('monitorToggle').onchange = (e) => applySetting({ monitor: e.target.checked });
  $('loginToggle').onchange = async (e) => {
    e.target.checked = await api.setOpenAtLogin(e.target.checked);
  };

  $('openSettings').onclick = () => setPanel(true);
  $('closeSettings').onclick = () => setPanel(false);
  $('scrim').onclick = () => setPanel(false);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('settings').classList.contains('open')) setPanel(false);
  });
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-link]');
    if (link) return api.openExternal(link.dataset.link);
    const btn = e.target.closest('[data-action]');
    if (btn) onGuideAction(btn.dataset.action);
  });

  let deviceTimer;
  navigator.mediaDevices.addEventListener('devicechange', () => {
    clearTimeout(deviceTimer);
    deviceTimer = setTimeout(async () => {
      const before = { inputId: settings.inputId, outputId: settings.outputId };
      await refreshDevices();
      if (settings.inputId !== before.inputId || settings.outputId !== before.outputId) {
        await engine.stop();
      }
      await ensureRunning();
    }, 500);
  });

  engine.onError = async (err) => {
    showError(friendlyError(err));
    await engine.stop();
    renderStatus();
  };
}

async function init() {
  info = await api.getInfo();
  driver = await api.driver.info();
  document.body.classList.add(`platform-${info.platform}`);
  $('version').textContent = `v${info.version}`;
  $('aboutVersion').textContent = `v${info.version}`;
  $('shortcut').textContent = info.shortcut
    .replace('CommandOrControl', info.platform === 'darwin' ? '⌘' : 'Ctrl')
    .replace('Alt', info.platform === 'darwin' ? '⌥' : 'Alt')
    .replaceAll('+', ' ');
  $('loginToggle').checked = info.openAtLogin;
  if (info.platform === 'linux') $('loginGroup').hidden = true;

  bindEvents();
  renderControls();
  requestAnimationFrame(drawScope);

  try {
    await unlockDeviceLabels();
  } catch (err) {
    showError(friendlyError(err));
  }
  await refreshDevices();
  await ensureRunning();
}

init();
