// Runs a PowerShell script for an npm script, started from Node instead of cmd.exe.
// Some Windows security settings (Defender attack-surface rules, antivirus) stop cmd.exe, which npm
// uses for scripts, from launching PowerShell and only print "Access is denied." Starting
// powershell.exe straight from Node avoids that.
//
// Usage: node scripts/run-ps.js <script.ps1> [arguments...]
'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('Usage: node scripts/run-ps.js <script.ps1> [arguments...]');
  process.exit(1);
}

const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const result = spawnSync(
  powershell,
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve(script), ...args],
  { stdio: 'inherit' },
);
if (result.error) {
  console.error(`Could not start PowerShell: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
