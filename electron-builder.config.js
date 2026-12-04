// electron-builder configuration for Calmic.
// Calmic ships its own "Calmic Microphone" driver:
//   Windows: drivers/windows/package/ holds the Microsoft-signed driver (see drivers/README.md).
//            Until it exists, the test-signed build from "npm run driver:win"
//            (drivers/windows/package-testsigned/) is bundled. That one only loads on PCs in
//            Windows test mode.
//   macOS:   build/macos-driver/CalmicAudio.driver, made by drivers/macos/build-driver.sh
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SIGNED_WIN_DIR = 'drivers/windows/package';
const TEST_WIN_DIR = 'drivers/windows/package-testsigned';
const winDriverDir = [SIGNED_WIN_DIR, TEST_WIN_DIR].find((dir) =>
  fs.existsSync(path.join(__dirname, dir, 'CalmicAudio.inf')),
);
const macDriver = path.join(__dirname, 'build', 'macos-driver', 'CalmicAudio.driver');
const hasWinDriver = Boolean(winDriverDir);
const hasMacDriver = fs.existsSync(macDriver);

if (process.argv.some((a) => /--win|-w\b/.test(a))) {
  if (!hasWinDriver) {
    throw new Error('[calmic] Calmic Microphone is missing. Run "npm run driver:win" first (see drivers/README.md).');
  }
  if (winDriverDir === TEST_WIN_DIR) {
    console.warn('[calmic] Bundling the TEST-SIGNED Calmic Microphone driver: it only loads on PCs in Windows test mode.');
    console.warn('[calmic] Put the Microsoft-signed driver in drivers/windows/package before publishing a release.');
  }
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
          { from: winDriverDir, to: 'driver/package' },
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
