import { AudioEngine, DEFAULT_SETTINGS, EQ_BANDS } from './audioEngine.js';

const api = window.calmic;
const engine = new AudioEngine();
const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const STORAGE_KEY = 'calmic.settings';

// Calmic's own virtual cable: "Calmic Input" (Windows/macOS) or "Calmic_Input" (Linux).
const CALMIC_OUTPUT = /Calmic[ _]Input/i;
// Output devices we can write clean audio into.
const VIRTUAL_OUTPUT = /CABLE Input|VB-Audio|BlackHole|Calmic|VoiceMeeter|Loopback|Soundflower/i;
// Virtual "microphones": never capture these, it would loop our own output back in.
const VIRTUAL_INPUT = /CABLE Output|VB-Audio|BlackHole|Calmic|VoiceMeeter|Loopback|Soundflower|Monitor of/i;

const ENGINE_NAMES = { gtcrn: 'Maximum', rnnoise: 'Lite', speex: 'Basic' };

const FX_BASE = { pitch: 0, robot: 0, drive: 0, echo: 0, reverb: 0, tone: 'full' };
const FX_PRESETS = [
  { id: 'natural', name: 'Natural', desc: 'No effect', p: {} },
  { id: 'deep', name: 'Deep', desc: 'Lower and fuller', p: { pitch: -4 } },
  { id: 'monster', name: 'Monster', desc: 'Huge and gritty', p: { pitch: -9, drive: 0.35, reverb: 0.2 } },
  { id: 'young', name: 'Young', desc: 'A bit higher', p: { pitch: 4 } },
  { id: 'chipmunk', name: 'Chipmunk', desc: 'Very high', p: { pitch: 9 } },
  { id: 'robot', name: 'Robot', desc: 'Metallic machine', p: { robot: 1, pitch: -1, drive: 0.15 } },
  { id: 'alien', name: 'Alien', desc: 'Ringing and high', p: { pitch: 5, robot: 0.55, reverb: 0.15 } },
  { id: 'radio', name: 'Radio', desc: 'AM broadcast', p: { tone: 'radio', drive: 0.3 } },
  { id: 'phone', name: 'Telephone', desc: 'Old phone line', p: { tone: 'phone', drive: 0.12 } },
  { id: 'megaphone', name: 'Megaphone', desc: 'Loud and harsh', p: { tone: 'megaphone', drive: 0.65 } },
  { id: 'cave', name: 'Cave', desc: 'Echo off rock', p: { echo: 0.5, reverb: 0.35 } },
  { id: 'hall', name: 'Concert hall', desc: 'Big room', p: { reverb: 0.6 } },
];

const SOUND_PRESETS = [
  { id: 'natural', name: 'Natural', eq: [0, 0, 0, 0, 0, 0], comp: { on: false }, deesser: { on: false } },
  {
    id: 'broadcast',
    name: 'Broadcast',
    eq: [3, -1, -2, 1, 3, 2],
    comp: { on: true, threshold: -22, ratio: 4, attack: 5, release: 150, makeup: 5 },
    deesser: { on: true, amount: 0.5 },
  },
  {
    id: 'podcast',
    name: 'Podcast',
    eq: [1.5, -1.5, -1, 1.5, 2, 1],
    comp: { on: true, threshold: -20, ratio: 3, attack: 10, release: 200, makeup: 4 },
    deesser: { on: true, amount: 0.4 },
  },
  {
    id: 'warm',
    name: 'Warm',
    eq: [3, 1.5, 0, -1, -1.5, -2],
    comp: { on: true, threshold: -24, ratio: 2, attack: 15, release: 250, makeup: 2 },
    deesser: { on: false },
  },
  {
    id: 'clear',
    name: 'Clear',
    eq: [-3, -2, 0, 2, 3, 2.5],
    comp: { on: true, threshold: -24, ratio: 2.5, attack: 8, release: 180, makeup: 3 },
    deesser: { on: true, amount: 0.3 },
  },
];

const FORMATS = {
  db: (v) => `${v} dB`,
  dbs: (v) => `${v > 0 ? '+' : ''}${v} dB`,
  pct: (v) => `${Math.round(v * 100)}%`,
  ratio: (v) => `${v}:1`,
  ms: (v) => `${v} ms`,
  st: (v) => (v === 0 ? '0 st' : `${v > 0 ? '+' : ''}${v} st`),
};

// Keys whose change re-tunes the sound away from the chosen Studio preset.
const STUDIO_KEYS = ['eq', 'comp', 'deesser'];

function loadSettings() {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  const merged = { ...structuredClone(DEFAULT_SETTINGS), scopeMode: 'wave', soundPreset: 'natural', ...saved };
  for (const key of ['comp', 'deesser', 'fx']) merged[key] = { ...DEFAULT_SETTINGS[key], ...(saved[key] || {}) };
  if (!Array.isArray(merged.eq) || merged.eq.length !== EQ_BANDS.length) merged.eq = [...DEFAULT_SETTINGS.eq];
  merged.muted = false; // never start muted
  return merged;
}

let settings = loadSettings();
let info = { platform: 'win32', shortcut: '', muteShortcut: '' };
let driver = { bundled: false };
let driverBusy = '';
let outputs = [];
let inputs = [];
let busy = false;
let page = 'overview';

let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)), 150);
}

function showError(message) {
  const el = $('error');
  el.hidden = !message;
  el.textContent = message || '';
}

const getKey = (path) => path.split('.').reduce((o, k) => o?.[k], settings);
function setKey(path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => o[k], settings)[last] = value;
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
  outputs = devices.filter((d) => d.kind === 'audiooutput').sort((a, b) => outputRank(b) - outputRank(a));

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
  hint.className = 'note';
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

function guideHtml() {
  const where = '<small>Zoom: Settings, Audio. Meet: Settings, Audio. Teams: Settings, Devices.</small>';
  if (info.platform === 'linux') {
    return `
      <ol class="steps">
        <li>Create the virtual microphone. No driver needed.<br/>
          <button class="btn" data-action="linux-create">Create</button><button class="btn ghost" data-action="linux-remove">Remove</button>
          <small data-linux-status></small></li>
        <li>Send clean audio to <code>Calmic_Input</code>.</li>
        <li>In your call app, choose <code>Calmic_Microphone</code> as the microphone.${where}</li>
      </ol>`;
  }
  // Calmic's own microphone: installed, or shipped with this copy and accepted by this PC.
  // Until Microsoft signs the Windows driver, Windows refuses it, so VB-Cable is used instead.
  if (hasCalmicDevice() || (driver.bundled && driver.trusted)) {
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
        <li>Send clean audio to <code>Calmic Input</code>.${ready ? ' Calmic picks it for you.' : ''}</li>
        <li>In your call app, choose <code>Calmic Microphone</code> as the microphone.${where}</li>
      </ol>`;
  }

  // Fallback: a free, already-signed virtual cable.
  const cable = CABLES[info.platform === 'darwin' ? 'darwin' : 'win32'];
  const installed = outputs.some((d) => cable.match.test(d.label));
  return `
    <ol class="steps">
      <li>${installed ? `<b>${cable.name}</b> is installed.` : `Install the free <b>${cable.name}</b>, one time only.`}
        ${installed ? '' : `<br/><button class="btn" data-action="cable">Download ${cable.name}</button><small>${cable.how}</small>`}</li>
      <li>Send clean audio to <code>${cable.sendTo}</code>.${installed ? ' Calmic picks it for you.' : ''}</li>
      <li>In your call app, choose <code>${cable.mic}</code> as the microphone.${where}</li>
    </ol>`;
}

/** Free virtual cables Calmic uses while its own microphone isn't available on this PC. */
const CABLES = {
  win32: {
    name: 'VB-Cable',
    url: 'https://vb-audio.com/Cable/',
    match: /CABLE Input/i,
    how: 'Unzip it, right-click <code>VBCABLE_Setup_x64.exe</code>, choose Run as administrator, click Install Driver, then restart.',
    sendTo: 'CABLE Input',
    mic: 'CABLE Output',
  },
  darwin: {
    name: 'BlackHole 2ch',
    url: 'https://existential.audio/blackhole/',
    match: /BlackHole/i,
    how: 'Or run <code>brew install blackhole-2ch</code> in Terminal.',
    sendTo: 'BlackHole 2ch',
    mic: 'BlackHole 2ch',
  },
};

function renderSetup() {
  // Inline card on the overview until a virtual device is in use.
  $('setupCard').hidden = isConfigured();
  $('setupBody').innerHTML = guideHtml();
  $('guideBody').innerHTML = guideHtml();
  if (info.platform === 'linux') api.linux.status().then(renderLinuxStatus);
}

function renderLinuxStatus(s) {
  for (const el of $$('[data-linux-status]')) {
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
  if (action === 'cable') return api.openExternal(CABLES[info.platform === 'darwin' ? 'darwin' : 'win32'].url);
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
  renderControls();
  if (engine.running) await withBusy(() => engine.update(partial));
  else await ensureRunning();
  renderControls();
}

/** Live changes from sliders: no busy spinner, no restart. */
function applyLive(top) {
  save();
  if (engine.running) engine.update({ [top]: settings[top] }).catch((err) => showError(friendlyError(err)));
}

async function togglePower() {
  if (busy) return;
  if (!settings.outputId) {
    showPage('overview');
    $('outputSelect').focus();
    return;
  }
  await applySetting({ enabled: !settings.enabled });
}

function toggleMute() {
  settings.muted = !settings.muted;
  applyLive('muted');
  renderControls();
}

function renderStatus() {
  const on = settings.enabled && engine.running;
  const power = $('power');
  power.setAttribute('aria-pressed', String(on));
  power.classList.toggle('disabled', !settings.outputId);
  const title = $('statusTitle');
  const text = $('statusText');
  let pill = 'Paused';

  if (!settings.outputId) {
    title.textContent = 'Finish setup';
    text.textContent = 'Calmic needs a virtual microphone to send your voice to.';
    pill = 'Setup needed';
  } else if (!engine.running) {
    title.textContent = inputs.length ? 'Paused' : 'No microphone';
    text.textContent = inputs.length ? 'Pick another device below.' : 'Plug one in to start.';
    pill = inputs.length ? 'Paused' : 'No microphone';
  } else if (on) {
    title.textContent = 'Noise removal is on';
    text.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = meetingMicName(currentOutputLabel());
    text.append('Calls hear you through ', b, '.');
    pill = 'Noise removal on';
  } else {
    title.textContent = 'Noise removal is off';
    text.textContent = 'Your voice goes through without noise removal.';
    pill = 'Noise removal off';
  }
  if (settings.muted && engine.running) pill = 'Microphone muted';

  const pillEl = $('statusPill');
  pillEl.classList.toggle('on', on && !settings.muted);
  pillEl.classList.toggle('muted', settings.muted && engine.running);
  $('statusPillText').textContent = pill;
  $('statEngine').textContent = settings.enabled ? ENGINE_NAMES[settings.engine] : 'Off';
  api.reportState({ enabled: settings.enabled, running: engine.running, muted: settings.muted });
}

function setFill(input) {
  const pct = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

const fxPresetName = () => FX_PRESETS.find((p) => p.id === settings.fx.preset)?.name || 'Custom';
const soundPresetName = () => SOUND_PRESETS.find((p) => p.id === settings.soundPreset)?.name || 'Custom';

/** Brings every control in line with `settings`. */
function renderControls() {
  for (const input of $$('input.switch[data-key]')) input.checked = Boolean(getKey(input.dataset.key));

  for (const box of $$('.slider[data-key]')) {
    const input = box.querySelector('input');
    const value = getKey(box.dataset.key);
    input.value = value;
    box.querySelector('output').textContent = FORMATS[box.dataset.fmt](value);
    const enabled = !box.dataset.enable || Boolean(getKey(box.dataset.enable));
    input.disabled = !enabled;
    box.classList.toggle('disabled', !enabled);
    setFill(input);
  }

  for (const group of $$('.segmented[data-key]')) {
    const value = String(getKey(group.dataset.key));
    for (const btn of group.querySelectorAll('button')) {
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(btn.dataset.value === value));
    }
  }

  for (const btn of $('engine').querySelectorAll('button')) {
    btn.setAttribute('aria-checked', String(btn.dataset.value === settings.engine));
  }
  for (const btn of $('soundPresets').querySelectorAll('button')) {
    btn.setAttribute('aria-checked', String(btn.dataset.value === settings.soundPreset));
  }
  for (const btn of $('fxPresets').querySelectorAll('button')) {
    btn.setAttribute('aria-checked', String(btn.dataset.value === settings.fx.preset));
  }

  $$('.band').forEach((band, i) => {
    band.querySelector('input').value = settings.eq[i];
    band.querySelector('output').textContent = FORMATS.dbs(settings.eq[i]);
    setFill(band.querySelector('input'));
  });
  document.querySelector('.eq').classList.toggle('off', !settings.eqOn || !settings.studioOn);

  $('fxBadge').hidden = !settings.fx.on;
  $('page-fx').classList.toggle('fx-off', !settings.fx.on);
  $('fxSummary').textContent = settings.fx.on ? fxPresetName() : 'Off';
  $('fxPresetName').textContent = fxPresetName();
  $('studioSummary').textContent = settings.studioOn ? soundPresetName() : 'Off';

  const mute = $('muteBtn');
  mute.setAttribute('aria-pressed', String(settings.muted));
  mute.querySelector('use').setAttribute('href', settings.muted ? '#i-mic-off' : '#i-mic');
  $('muteText').textContent = settings.muted ? 'Muted' : 'Mute mic';
  eqDirty = true;
  if (page === 'fx') drawPresetGlyphs();
  renderStatus();
}

// ---------------------------------------------------------------- generic controls

function buildSliders() {
  for (const box of $$('.slider[data-key]')) {
    const { label, min, max, step } = box.dataset;
    box.innerHTML = `<div class="slider-top"><span>${label}</span><output></output></div>
      <input type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}" />`;
    const input = box.querySelector('input');
    const key = box.dataset.key;
    const top = key.split('.')[0];
    const live = box.dataset.live !== 'false';

    input.addEventListener('input', () => {
      const value = Number(input.value);
      setKey(key, value);
      box.querySelector('output').textContent = FORMATS[box.dataset.fmt](value);
      setFill(input);
      if (top === 'fx') settings.fx.preset = 'custom';
      if (STUDIO_KEYS.includes(top)) settings.soundPreset = 'custom';
      if (live) applyLive(top);
    });
    input.addEventListener('change', () => {
      if (!live) applySetting({ [top]: settings[top] });
      else renderControls();
    });
  }

  for (const input of $$('input.switch[data-key]')) {
    input.addEventListener('change', () => {
      const key = input.dataset.key;
      const top = key.split('.')[0];
      setKey(key, input.checked);
      if (STUDIO_KEYS.includes(top)) settings.soundPreset = 'custom';
      applySetting({ [top]: settings[top] });
    });
  }

  for (const group of $$('.segmented[data-key]')) {
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const key = group.dataset.key;
      const top = key.split('.')[0];
      setKey(key, group.dataset.type === 'number' ? Number(btn.dataset.value) : btn.dataset.value);
      if (top === 'fx') settings.fx.preset = 'custom';
      applySetting({ [top]: settings[top] });
    });
  }
}

// ---------------------------------------------------------------- presets

function buildPresets() {
  const sound = $('soundPresets');
  for (const p of SOUND_PRESETS) {
    const btn = document.createElement('button');
    btn.dataset.value = p.id;
    btn.setAttribute('role', 'radio');
    btn.textContent = p.name;
    sound.append(btn);
  }
  sound.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const p = SOUND_PRESETS.find((x) => x.id === btn.dataset.value);
    applySetting({
      soundPreset: p.id,
      studioOn: true,
      eqOn: true,
      eq: [...p.eq],
      comp: { ...settings.comp, ...p.comp },
      deesser: { ...settings.deesser, ...p.deesser },
    });
  });

  const fx = $('fxPresets');
  for (const p of FX_PRESETS) {
    const btn = document.createElement('button');
    btn.className = 'preset';
    btn.dataset.value = p.id;
    btn.setAttribute('role', 'radio');
    btn.innerHTML = `<canvas aria-hidden="true"></canvas><b>${p.name}</b><span>${p.desc}</span>`;
    fx.append(btn);
  }
  fx.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const p = FX_PRESETS.find((x) => x.id === btn.dataset.value);
    const on = p.id === 'natural' ? settings.fx.on : true;
    applySetting({ fx: { ...settings.fx, ...FX_BASE, ...p.p, preset: p.id, on } });
  });
}

/** A small picture of what each effect does to a burst of speech. */
function drawPresetGlyphs() {
  for (const btn of $$('.preset')) {
    const canvas = btn.querySelector('canvas');
    const p = { ...FX_BASE, ...FX_PRESETS.find((x) => x.id === btn.dataset.value).p };
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w) continue;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    c.strokeStyle = btn.getAttribute('aria-checked') === 'true' ? '#000' : '#fff';
    c.lineWidth = 1.2;
    c.beginPath();
    const freq = 7 * Math.pow(2, p.pitch / 12);
    const band = p.tone === 'full' ? 1 : 0.6;
    for (let x = 0; x <= w; x++) {
      const t = x / w;
      const burst = (u) => (u >= 0 && u < 0.5 ? Math.sin(Math.PI * (u / 0.5)) : 0);
      let env = burst(t) + p.echo * 0.55 * burst(t - 0.32) + p.echo * 0.3 * burst(t - 0.64);
      if (t >= 0.25) env += p.reverb * 0.7 * Math.exp(-(t - 0.25) * 4) * (t < 0.5 ? (t - 0.25) / 0.25 : 1);
      let y = Math.sin(2 * Math.PI * freq * t);
      y = (1 - p.robot) * y + p.robot * Math.sign(y) * Math.abs(Math.sin(2 * Math.PI * 1.5 * t));
      if (p.drive > 0) y = Math.tanh(y * (1 + p.drive * 6)) / Math.tanh(1 + p.drive * 6);
      const py = h / 2 - y * env * band * (h / 2 - 2);
      if (x === 0) c.moveTo(x, py);
      else c.lineTo(x, py);
    }
    c.stroke();
  }
}

// ---------------------------------------------------------------- equalizer

const offline = new OfflineAudioContext(1, 128, 48000);
const eqFilters = EQ_BANDS.map((band) => {
  const f = offline.createBiquadFilter();
  f.type = band.type;
  f.frequency.value = band.freq;
  if (band.q) f.Q.value = band.q;
  return f;
});
const EQ_POINTS = 240;
const eqFreqs = new Float32Array(EQ_POINTS).map((_, i) => 20 * Math.pow(1000, i / (EQ_POINTS - 1)));
const eqMag = new Float32Array(EQ_POINTS);
const eqPhase = new Float32Array(EQ_POINTS);
const EQ_RANGE = 15;
let eqDirty = true;
let eqDrag = -1;

const logX = (f, w, lo = 20, hi = 20000) => (Math.log(f / lo) / Math.log(hi / lo)) * w;

function buildEq() {
  const box = $('eqBands');
  EQ_BANDS.forEach((band, i) => {
    const el = document.createElement('div');
    el.className = 'band';
    el.innerHTML = `<label>${band.label}</label><input type="range" min="-12" max="12" step="0.5" aria-label="${band.label} Hz" /><output></output>`;
    const input = el.querySelector('input');
    input.addEventListener('input', () => setBand(i, Number(input.value)));
    box.append(el);
  });
  $('eqReset').onclick = () => applySetting({ eq: [0, 0, 0, 0, 0, 0], soundPreset: 'custom' });

  const canvas = $('eqCurve');
  const bandAt = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    let best = 0;
    EQ_BANDS.forEach((b, i) => {
      if (Math.abs(logX(b.freq, r.width) - x) < Math.abs(logX(EQ_BANDS[best].freq, r.width) - x)) best = i;
    });
    return best;
  };
  const gainAt = (e) => {
    const r = canvas.getBoundingClientRect();
    const g = ((r.height / 2 - (e.clientY - r.top)) / (r.height / 2)) * EQ_RANGE;
    return Math.max(-12, Math.min(12, Math.round(g * 2) / 2));
  };
  canvas.addEventListener('pointerdown', (e) => {
    eqDrag = bandAt(e);
    canvas.setPointerCapture(e.pointerId);
    setBand(eqDrag, gainAt(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (eqDrag >= 0) setBand(eqDrag, gainAt(e));
  });
  canvas.addEventListener('pointerup', () => {
    eqDrag = -1;
    renderControls();
  });
  canvas.addEventListener('dblclick', (e) => setBand(bandAt(e), 0));
}

function setBand(i, gain) {
  settings.eq[i] = gain;
  settings.soundPreset = 'custom';
  const band = $$('.band')[i];
  band.querySelector('input').value = gain;
  band.querySelector('output').textContent = FORMATS.dbs(gain);
  setFill(band.querySelector('input'));
  eqDirty = true;
  applyLive('eq');
  if (!settings.eqOn || !settings.studioOn) applySetting({ eqOn: true, studioOn: true });
}

const specIn = new Float32Array(1024);
const specOut = new Float32Array(1024);

function drawEq() {
  const canvas = $('eqCurve');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Grid.
  ctx.strokeStyle = '#161616';
  ctx.lineWidth = 1;
  ctx.font = '10px Geist, system-ui';
  ctx.fillStyle = '#4a4a4a';
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
    const x = Math.round(logX(f, w)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 3, h - 4);
  }
  for (const db of [-12, -6, 0, 6, 12]) {
    const y = Math.round(h / 2 - (db / EQ_RANGE) * (h / 2)) + 0.5;
    ctx.strokeStyle = db === 0 ? '#262626' : '#141414';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    if (db) ctx.fillText(`${db > 0 ? '+' : ''}${db}`, 4, y - 3);
  }

  // Live voice spectrum behind the curve.
  if (engine.spectrum(specIn, specOut)) {
    ctx.beginPath();
    ctx.moveTo(0, h);
    const nyq = 24000;
    for (let i = 1; i < specOut.length; i++) {
      const f = (i / specOut.length) * nyq;
      if (f < 20) continue;
      const x = logX(f, w);
      const v = Math.max(0, Math.min(1, (specOut[i] + 100) / 80));
      ctx.lineTo(x, h - v * h * 0.9);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
  }

  // Combined response of the six bands.
  const active = settings.eqOn && settings.studioOn;
  const total = new Float32Array(EQ_POINTS);
  eqFilters.forEach((f, i) => {
    f.gain.value = settings.eq[i];
    f.getFrequencyResponse(eqFreqs, eqMag, eqPhase);
    for (let k = 0; k < EQ_POINTS; k++) total[k] += 20 * Math.log10(eqMag[k]);
  });
  const yOf = (db) => h / 2 - (db / EQ_RANGE) * (h / 2);
  ctx.beginPath();
  for (let k = 0; k < EQ_POINTS; k++) {
    const x = logX(eqFreqs[k], w);
    if (k === 0) ctx.moveTo(x, yOf(total[k]));
    else ctx.lineTo(x, yOf(total[k]));
  }
  ctx.strokeStyle = active ? '#fff' : '#555';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.lineTo(w, h / 2);
  ctx.lineTo(0, h / 2);
  ctx.closePath();
  ctx.fillStyle = active ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)';
  ctx.fill();

  // Draggable band handles.
  EQ_BANDS.forEach((b, i) => {
    const x = logX(b.freq, w);
    const y = yOf(settings.eq[i]);
    ctx.beginPath();
    ctx.arc(x, y, eqDrag === i ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = active ? '#fff' : '#666';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  eqDirty = false;
}

// ---------------------------------------------------------------- live views and meters

const scope = $('scope');
const sctx = scope.getContext('2d');
const COL = 2;
const COL_GAP = 2;
const STEP_MS = 40;
let history = [];
let lastStep = 0;
let lastText = 0;
let reduction = null;
let activeSince = null;
const peak = { in: -60, out: -60 };

const toDb = (level) => 20 * Math.log10(Math.max(level, 1e-6));
// -60 dB .. 0 dB mapped to 0..1, so quiet room noise is still visible.
const toUnit = (level) => Math.min(1, Math.max(0, (toDb(level) + 60) / 60));

function resizeCanvas(canvas, ctx) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
new ResizeObserver(() => resizeCanvas(scope, sctx)).observe(scope);

function drawWave(w, h) {
  const mid = h / 2;
  const maxH = h * 0.46;
  ctx0(w, h);
  for (let i = 0; i < history.length; i++) {
    const x = w - (history.length - i) * (COL + COL_GAP);
    if (x + COL < 0) continue;
    const { raw, clean } = history[i];
    const rh = Math.max(raw * maxH, 0.5);
    sctx.fillStyle = '#333';
    sctx.fillRect(x, mid - rh, COL, rh * 2);
    if (clean > 0.02) {
      const ch = clean * maxH;
      sctx.fillStyle = '#fff';
      sctx.fillRect(x, mid - ch, COL, ch * 2);
    }
  }
}

function ctx0(w, h) {
  sctx.clearRect(0, 0, w, h);
}

function drawSpectrum(w, h) {
  ctx0(w, h);
  const lo = 50;
  const hi = 16000;
  sctx.font = '10px Geist, system-ui';
  for (const f of [100, 200, 500, 1000, 2000, 5000, 10000]) {
    const x = Math.round(logX(f, w, lo, hi)) + 0.5;
    sctx.strokeStyle = '#141414';
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x, h);
    sctx.stroke();
    sctx.fillStyle = '#444';
    sctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 3, h - 4);
  }
  if (!engine.spectrum(specIn, specOut)) return;
  const nyq = 24000;
  const path = (buf) => {
    sctx.beginPath();
    sctx.moveTo(0, h);
    for (let i = 1; i < buf.length; i++) {
      const f = (i / buf.length) * nyq;
      if (f < lo || f > hi) continue;
      const v = Math.max(0, Math.min(1, (buf[i] + 105) / 85));
      sctx.lineTo(logX(f, w, lo, hi), h - v * (h - 6));
    }
    sctx.lineTo(w, h);
  };
  path(specIn);
  sctx.fillStyle = '#262626';
  sctx.fill();
  path(specOut);
  sctx.fillStyle = 'rgba(255,255,255,0.07)';
  sctx.fill();
  sctx.strokeStyle = '#fff';
  sctx.lineWidth = 1.4;
  sctx.stroke();
}

function setMeter(id, dbId, level, key) {
  const db = toDb(level);
  // Fast rise, slow fall, like a hardware meter.
  peak[key] = db > peak[key] ? db : Math.max(-60, peak[key] - 1.2);
  $(id).style.width = `${Math.max(0, (peak[key] + 60) / 60) * 100}%`;
  return peak[key];
}

function frame(now) {
  const running = engine.running;
  const lv = running ? engine.levels() : null;

  if (now - lastStep >= STEP_MS) {
    lastStep = now;
    history.push(lv ? { raw: toUnit(lv.input), clean: toUnit(lv.output) } : { raw: 0, clean: 0 });
    const max = Math.ceil(scope.clientWidth / (COL + COL_GAP)) + 1;
    if (history.length > max) history = history.slice(-max);
  }

  // "Noise removed": how much quieter the model output is than the mic, smoothed.
  // Skip the first moments after starting, while the model is still loading.
  if (!lv || !settings.enabled) activeSince = null;
  else if (activeSince == null) activeSince = now;
  const warmedUp = activeSince != null && now - activeSince > 1500;
  if (lv && settings.enabled && warmedUp && lv.inputRms > 1e-4) {
    const db = Math.min(45, 20 * Math.log10(lv.inputRms / Math.max(lv.denoisedRms, 1e-6)));
    reduction = reduction == null ? db : reduction * 0.97 + db * 0.03;
  } else if (!lv || !settings.enabled) {
    reduction = null;
  }

  const inDb = setMeter('meterIn', 'meterInDb', lv ? lv.input : 0, 'in');
  const outDb = setMeter('meterOut', 'meterOutDb', lv ? lv.output : 0, 'out');
  const gr = lv ? Math.min(0, lv.reduction) : 0;
  $('grMeter').style.width = `${Math.min(1, -gr / 20) * 100}%`;

  if (now - lastText > 120) {
    lastText = now;
    const fmt = (db) => (db <= -59 ? '-∞' : `${Math.round(db)}`);
    $('meterInDb').textContent = fmt(inDb);
    $('meterOutDb').textContent = fmt(outDb);
    $('grValue').textContent = `${gr > -0.5 ? 0 : gr.toFixed(1)} dB`;
    $('statReduction').textContent = reduction == null ? '–' : `${Math.max(0, Math.round(reduction))} dB`;
    const lat = engine.latencyMs();
    $('statLatency').textContent = lat == null ? '–' : `${lat} ms`;
  }

  if (page === 'overview') {
    const w = scope.clientWidth;
    const h = scope.clientHeight;
    if (settings.scopeMode === 'spectrum') drawSpectrum(w, h);
    else drawWave(w, h);
  }
  if (page === 'studio' && (eqDirty || running)) drawEq();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- mic test

let testClips = null;
let testAudio = null;

async function recordTest() {
  const btn = $('recordTest');
  if (btn.classList.contains('recording')) return;
  if (!engine.running) {
    showError('Calmic has to be running to record a test. Finish setup first.');
    return;
  }
  stopTestPlayback();
  btn.classList.add('recording');
  btn.querySelector('span').textContent = 'Recording… say something';
  const bar = $('recordProgress');
  bar.hidden = false;
  const fill = bar.querySelector('i');
  fill.style.transition = 'none';
  fill.style.width = '0';
  requestAnimationFrame(() => {
    fill.style.transition = 'width 5s linear';
    fill.style.width = '100%';
  });
  try {
    const clips = await engine.recordTest(5);
    if (testClips) Object.values(testClips).forEach((u) => URL.revokeObjectURL(u));
    testClips = { raw: URL.createObjectURL(clips.raw), clean: URL.createObjectURL(clips.clean) };
    $('abPlayers').hidden = false;
  } catch (err) {
    showError(friendlyError(err));
  } finally {
    btn.classList.remove('recording');
    btn.querySelector('span').textContent = 'Record again';
    bar.hidden = true;
  }
}

function stopTestPlayback() {
  if (testAudio) {
    testAudio.pause();
    testAudio = null;
  }
  $$('[data-play]').forEach((b) => b.classList.remove('playing'));
}

async function playTest(which) {
  const btn = document.querySelector(`[data-play="${which}"]`);
  const wasPlaying = btn.classList.contains('playing');
  stopTestPlayback();
  if (wasPlaying || !testClips) return;
  testAudio = new Audio(testClips[which]);
  await testAudio.setSinkId('default').catch(() => {});
  btn.classList.add('playing');
  testAudio.onended = stopTestPlayback;
  await testAudio.play();
}

// ---------------------------------------------------------------- pages

function showPage(id) {
  page = id;
  for (const el of $$('.page')) el.hidden = el.dataset.page !== id;
  for (const btn of $$('.nav-item')) btn.setAttribute('aria-selected', String(btn.dataset.page === id));
  if (id === 'fx') requestAnimationFrame(drawPresetGlyphs);
  if (id === 'studio') eqDirty = true;
  $('content').scrollTop = 0;
}

// ---------------------------------------------------------------- wiring

function bindEvents() {
  $('power').onclick = togglePower;
  api.onToggle(togglePower);
  api.onMute(toggleMute);
  $('muteBtn').onclick = toggleMute;

  for (const btn of $$('.nav-item')) btn.onclick = () => showPage(btn.dataset.page);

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

  $('loginToggle').onchange = async (e) => {
    e.target.checked = await api.setOpenAtLogin(e.target.checked);
  };
  $('resetAudio').onclick = () => {
    const keep = ['inputId', 'outputId', 'enabled', 'monitor'];
    const fresh = structuredClone(DEFAULT_SETTINGS);
    for (const k of keep) delete fresh[k];
    applySetting({ ...fresh, soundPreset: 'natural', muted: settings.muted });
  };

  $('recordTest').onclick = recordTest;
  $('abPlayers').onclick = (e) => {
    const btn = e.target.closest('[data-play]');
    if (btn) playTest(btn.dataset.play);
  };
  $('error').onclick = () => showError('');

  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-link]');
    if (link) return api.openExternal(link.dataset.link);
    const btn = e.target.closest('[data-action]');
    if (btn) onGuideAction(btn.dataset.action);
  });
  document.addEventListener('keydown', (e) => {
    // Ctrl/Cmd + 1..5 switches pages.
    if ((e.ctrlKey || e.metaKey) && e.key >= '1' && e.key <= '5') {
      showPage($$('.nav-item')[Number(e.key) - 1].dataset.page);
    }
  });
  window.addEventListener('resize', () => page === 'fx' && drawPresetGlyphs());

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

const prettyShortcut = (s) =>
  s
    .replace('CommandOrControl', info.platform === 'darwin' ? '⌘' : 'Ctrl')
    .replace('Alt', info.platform === 'darwin' ? '⌥' : 'Alt')
    .replaceAll('+', ' ');

async function init() {
  info = await api.getInfo();
  driver = await api.driver.info();
  document.body.classList.add(`platform-${info.platform}`);
  $('version').textContent = `Calmic v${info.version}`;
  $('aboutVersion').textContent = `v${info.version}`;
  $('shortcut').textContent = prettyShortcut(info.shortcut);
  $('muteShortcut').textContent = prettyShortcut(info.muteShortcut || '');
  $('muteKbd').textContent = prettyShortcut(info.muteShortcut || '');
  $('loginToggle').checked = info.openAtLogin;
  if (info.platform === 'linux') $('loginGroup').hidden = true;

  buildSliders();
  buildPresets();
  buildEq();
  bindEvents();
  showPage('overview');
  renderControls();
  requestAnimationFrame(frame);

  try {
    await unlockDeviceLabels();
  } catch (err) {
    showError(friendlyError(err));
  }
  await refreshDevices();
  await ensureRunning();
}

init();
