// electron-builder configuration for Calmic.
// The "Calmic Microphone" driver is bundled only when it has been built:
//   Windows: drivers/windows/package/CalmicAudio.inf (+ .sys, .cat), see drivers/windows/SIGNING.md
//   macOS:   build/macos-driver/CalmicAudio.driver, made by drivers/macos/build-driver.sh
// Without it the app still works with VB-Cable / BlackHole.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const winDriver = path.join(__dirname, 'drivers', 'windows', 'package', 'CalmicAudio.inf');
const macDriver = path.join(__dirname, 'build', 'macos-driver', 'CalmicAudio.driver');
const hasWinDriver = fs.existsSync(winDriver);
const hasMacDriver = fs.existsSync(macDriver);

if (process.argv.some((a) => /--win|-w\b/.test(a)) && !hasWinDriver) {
  console.warn('[calmic] No Windows driver package found: building without Calmic Microphone.');
}

module.exports = {
  appId: 'com.calmic.app',
  productName: 'Calmic',
  copyright: 'Copyright © 2026 AnCode',
  directories: { output: 'release', buildResources: 'build' },
  files: [
    'src/**/*',
    'build/*.png',
    'package.json',
    // Only what the app loads at run time: no source maps, type files or extra font subsets.
    '!**/*.{map,ts,cts,mts,md}',
    '!**/node_modules/@sapphi-red/web-noise-suppressor/dist/index.cjs',
    '!**/node_modules/@fontsource-variable/geist/files/!(geist-latin-wght-normal.woff2)',
    '!**/node_modules/@fontsource-variable/geist/*.css',
  ],

  // Smaller installers: maximum LZMA compression, English-only Chromium UI strings
  // (Calmic's own interface is English) and no unused Chromium parts (scripts/after-pack.js).
  compression: 'maximum',
  electronLanguages: ['en-US'],
  afterPack: './scripts/after-pack.js',

  win: {
    target: ['nsis'],
    icon: 'build/icon.png',
    artifactName: 'Calmic-Setup.${ext}',
    extraResources: hasWinDriver
      ? [
          { from: 'drivers/windows/package', to: 'driver/package' },
          { from: 'drivers/windows/install-driver.ps1', to: 'driver/install-driver.ps1' },
        ]
      : [],
  },
  nsis: {
    oneClick: false,
    // Installing the driver needs administrator rights, so install for all users.
    perMachine: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    include: 'build/installer.nsh',
  },

  mac: {
    // A .pkg (not a .dmg) so the installer can put the driver in place.
    target: [{ target: 'pkg', arch: ['universal'] }],
    category: 'public.app-category.productivity',
    icon: 'build/icon.png',
    hardenedRuntime: true,
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.plist',
    extendInfo: {
      NSMicrophoneUsageDescription: 'Calmic needs your microphone to remove background noise from your voice.',
    },
    artifactName: 'Calmic.${ext}',
    identity: '-',
    extraResources: hasMacDriver ? [{ from: 'build/macos-driver/CalmicAudio.driver', to: 'CalmicAudio.driver' }] : [],
  },
  pkg: {
    scripts: 'build/pkg-scripts',
    installLocation: '/Applications',
    isRelocatable: false,
  },

  linux: {
    target: [
      { target: 'AppImage', arch: ['x64'] },
      { target: 'deb', arch: ['x64'] },
    ],
    category: 'AudioVideo',
    icon: 'build/icon.png',
    maintainer: 'AnCode (https://www.ancode.space)',
    artifactName: 'Calmic.${ext}',
  },

  publish: [{ provider: 'github', owner: '19smabtahinoor', repo: 'Calmic', releaseType: 'release' }],
};
