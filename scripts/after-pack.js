// electron-builder afterPack hook: drops parts of Chromium that Calmic never uses, before the
// installer is compressed. Calmic draws with 2D canvas only and never uses WebGPU, which is the
// only user of the DirectX shader compiler (dxcompiler.dll + dxil.dll, about 25 MB).
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const UNUSED = {
  win32: ['dxcompiler.dll', 'dxil.dll'],
  linux: [],
  darwin: [],
};

exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName;
  let saved = 0;
  for (const name of UNUSED[platform] || []) {
    const file = path.join(context.appOutDir, name);
    if (!fs.existsSync(file)) continue;
    saved += fs.statSync(file).size;
    fs.rmSync(file);
  }
  if (saved) console.log(`  • [calmic] removed unused Chromium files: ${(saved / 1048576).toFixed(1)} MB`);
};
