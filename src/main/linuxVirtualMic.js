'use strict';

/**
 * Linux virtual microphone via PulseAudio / PipeWire (pipewire-pulse).
 *
 * Creates:
 *   - a null sink  "Calmic_Input"       -> Calmic plays the cleaned audio here
 *   - a remap source "Calmic_Microphone" -> meeting apps pick this as their mic
 */

const { execFile, execFileSync } = require('node:child_process');

const SINK = 'calmic_sink';
const SOURCE = 'calmic_mic';

function pactl(args) {
  return new Promise((resolve, reject) => {
    execFile('pactl', args, { timeout: 5000 }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim()));
      else resolve(stdout.trim());
    });
  });
}

async function findModules() {
  const out = await pactl(['list', 'short', 'modules']);
  return out
    .split('\n')
    .filter((line) => line.includes(`sink_name=${SINK}`) || line.includes(`source_name=${SOURCE}`))
    .map((line) => line.split('\t')[0]);
}

async function status() {
  if (process.platform !== 'linux') return { supported: false, active: false };
  try {
    const modules = await findModules();
    return { supported: true, active: modules.length >= 2 };
  } catch (err) {
    return { supported: false, active: false, error: `pactl not available: ${err.message}` };
  }
}

async function create() {
  if (process.platform !== 'linux') return { ok: false, error: 'Only available on Linux' };
  try {
    if ((await status()).active) return { ok: true };
    await remove(); // clear any half-created leftovers
    await pactl([
      'load-module',
      'module-null-sink',
      `sink_name=${SINK}`,
      'sink_properties=device.description=Calmic_Input',
    ]);
    await pactl([
      'load-module',
      'module-remap-source',
      `master=${SINK}.monitor`,
      `source_name=${SOURCE}`,
      'source_properties=device.description=Calmic_Microphone',
    ]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function remove() {
  if (process.platform !== 'linux') return { ok: true };
  try {
    const modules = await findModules();
    // Unload the source first, it depends on the sink.
    for (const id of modules.reverse()) await pactl(['unload-module', id]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/** Used while quitting, when there is no time for async work. */
function removeSync() {
  if (process.platform !== 'linux') return;
  try {
    const out = execFileSync('pactl', ['list', 'short', 'modules'], { timeout: 3000 }).toString();
    const ids = out
      .split('\n')
      .filter((l) => l.includes(`sink_name=${SINK}`) || l.includes(`source_name=${SOURCE}`))
      .map((l) => l.split('\t')[0])
      .reverse();
    for (const id of ids) execFileSync('pactl', ['unload-module', id], { timeout: 3000 });
  } catch {
    // pactl missing or already gone: nothing to clean up.
  }
}

module.exports = { status, create, remove, removeSync };
