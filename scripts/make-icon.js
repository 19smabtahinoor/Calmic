// Generates the Calmic app icon and tray icons with no dependencies.
//   build/icon.png                    1024px app icon (electron-builder makes .ico / .icns from it)
//   build/tray-on.png, tray-off.png   32px tray icons for Windows / Linux
//   build/trayOnTemplate(@2x).png     macOS menu-bar template icons (black + alpha)
//   build/trayOffTemplate(@2x).png
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = path.join(__dirname, '..', 'build');

function roundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - hw + r;
  const dy = Math.abs(y - cy) - hh + r;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r;
}

// The mark: a calm voice in the middle, the noise on the edges reduced to dots.
const BARS = [0.0, 0.3, 0.56, 0.3, 0.0];
const BAR_W = 0.085;
const GAP = 0.06;
const TOTAL = BARS.length * BAR_W + (BARS.length - 1) * GAP;

function inMark(u, v, scale) {
  for (let i = 0; i < BARS.length; i++) {
    const cx = 0.5 + (-TOTAL / 2 + BAR_W / 2 + i * (BAR_W + GAP)) * scale;
    const hh = Math.max(BARS[i], BAR_W) * scale * 0.5;
    const hw = (BAR_W / 2) * scale;
    if (roundRect(u, v, cx, 0.5, hw, hh, hw) <= 0) return true;
  }
  return false;
}

/**
 * style:
 *   app       black squircle, white mark, fine grey rim
 *   tray      black squircle, mark in `markRGB`
 *   template  transparent, black mark with `markAlpha` (macOS adapts the colour)
 */
function render(size, { style, markRGB = [255, 255, 255], markAlpha = 255 }) {
  const SS = 4;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const sample = (u, v) => {
    if (style === 'template') {
      return inMark(u, v, 1.45) ? [0, 0, 0, markAlpha] : [0, 0, 0, 0];
    }
    const inset = style === 'app' ? 0.46 : 0.5;
    const radius = style === 'app' ? 0.22 : 0.24;
    const d = roundRect(u, v, 0.5, 0.5, inset, inset, radius);
    if (d > 0) return [0, 0, 0, 0];
    if (style === 'app' && d > -0.006) return [58, 58, 58, 255]; // subtle rim so it shows on dark docks
    if (inMark(u, v, style === 'app' ? 1 : 1.15)) return [...markRGB, 255];
    return [0, 0, 0, 255];
  };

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

fs.mkdirSync(OUT, { recursive: true });
const files = {
  'icon.png': render(1024, { style: 'app' }),
  'tray-on.png': render(32, { style: 'tray' }),
  'tray-off.png': render(32, { style: 'tray', markRGB: [110, 110, 110] }),
  'trayOnTemplate.png': render(16, { style: 'template' }),
  'trayOnTemplate@2x.png': render(32, { style: 'template' }),
  'trayOffTemplate.png': render(16, { style: 'template', markAlpha: 100 }),
  'trayOffTemplate@2x.png': render(32, { style: 'template', markAlpha: 100 }),
};
for (const [name, png] of Object.entries(files)) {
  fs.writeFileSync(path.join(OUT, name), png);
  console.log(`Wrote build/${name}`);
}
