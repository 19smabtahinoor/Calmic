// Generates the Calmic logo, app icon and tray icons with no dependencies.
//
// The mark: one line that starts as a restless wave and settles into a calm, flat line.
// That is what Calmic does to your microphone.
//
//   build/icon.png                    1024px app icon (electron-builder makes .ico / .icns)
//   build/tray-on.png, tray-off.png   32px tray icons for Windows / Linux
//   build/trayOnTemplate(@2x).png     macOS menu-bar template icons (black + alpha)
//   build/trayOffTemplate(@2x).png
//   website/icon.png                  256px app icon for the website
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'build');

// ---------------------------------------------------------------- geometry

function roundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - hw + r;
  const dy = Math.abs(y - cy) - hh + r;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r;
}

/**
 * The calming wave as a polyline in unit coordinates.
 * A sine whose loudness fades to zero at `calmAt`, followed by a flat, calm line.
 */
function wavePoints({ x0 = 0.2, x1 = 0.8, amp = 0.2, cycles = 2, calmAt = 0.66, steps = 600 } = {}) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const env = t < calmAt ? Math.pow(1 - t / calmAt, 1.4) : 0;
    const y = 0.5 - amp * env * Math.sin((2 * Math.PI * cycles * t) / calmAt);
    pts.push([x0 + (x1 - x0) * t, y]);
  }
  return pts;
}

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/** Distance from (u, v) to the wave; segments are sorted by x, so only nearby ones are checked. */
function makeWave(opts, scale = 1) {
  const pts = wavePoints(opts).map(([x, y]) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale]);
  return (u, v, reach) => {
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      if (Math.max(ax, bx) < u - reach || Math.min(ax, bx) > u + reach) continue;
      best = Math.min(best, segDist(u, v, ax, ay, bx, by));
    }
    return best;
  };
}

// ---------------------------------------------------------------- rendering

/**
 * style:
 *   app       black squircle, white wave, fine grey rim
 *   tray      black squircle, wave in `markRGB`
 *   template  transparent, black wave with `markAlpha` (macOS adapts the colour)
 *   mark      transparent, white wave only (website)
 */
function render(size, { style, markRGB = [255, 255, 255], markAlpha = 255 }) {
  const SS = size >= 256 ? 3 : 5;
  const scale = style === 'app' ? 1 : style === 'tray' ? 1.08 : 1.3;
  const half = (style === 'app' ? 0.03 : style === 'tray' ? 0.05 : 0.055) * scale; // stroke half-width
  const dist = makeWave({}, scale);

  const sample = (u, v) => {
    const onWave = dist(u, v, half * 1.5) <= half;
    if (style === 'template') return onWave ? [0, 0, 0, markAlpha] : [0, 0, 0, 0];
    if (style === 'mark') return onWave ? [255, 255, 255, 255] : [0, 0, 0, 0];

    const inset = style === 'app' ? 0.46 : 0.5;
    const radius = style === 'app' ? 0.22 : 0.24;
    const d = roundRect(u, v, 0.5, 0.5, inset, inset, radius);
    if (d > 0) return [0, 0, 0, 0];
    if (style === 'app' && d > -0.006) return [58, 58, 58, 255]; // rim so it shows on dark docks
    if (onWave) return [...markRGB, 255];
    return [0, 0, 0, 255];
  };

  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const s = sample((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
          r += s[0] * s[3];
          g += s[1] * s[3];
          b += s[2] * s[3];
          a += s[3];
        }
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round(a / (SS * SS));
    }
  }
  return encodePng(size, raw);
}

// ---------------------------------------------------------------- PNG encoding

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- output

fs.mkdirSync(OUT, { recursive: true });
const files = {
  'build/icon.png': render(1024, { style: 'app' }),
  'build/tray-on.png': render(32, { style: 'tray' }),
  'build/tray-off.png': render(32, { style: 'tray', markRGB: [110, 110, 110] }),
  'build/trayOnTemplate.png': render(16, { style: 'template' }),
  'build/trayOnTemplate@2x.png': render(32, { style: 'template' }),
  'build/trayOffTemplate.png': render(16, { style: 'template', markAlpha: 100 }),
  'build/trayOffTemplate@2x.png': render(32, { style: 'template', markAlpha: 100 }),
  'website/icon.png': render(256, { style: 'app' }),
};
for (const [name, png] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(ROOT, name)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, name), png);
  console.log(`Wrote ${name}`);
}
