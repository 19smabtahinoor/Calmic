// Publishes the installers in release/ as a GitHub Release, so the website and README download links work.
// Installers are never committed to git (GitHub refuses files over 100 MB); release files can be up to 2 GB.
//
// Usage (PowerShell):  $env:GH_TOKEN = "<token>";  npm run publish:release
// Usage (bash):        GH_TOKEN=<token> npm run publish:release
//
// The token needs access to the Calmic repository with "Contents: Read and write"
// (github.com/settings/personal-access-tokens/new). The release is tagged v<version from package.json>,
// and its notes come from that version's entry in website/changelog.json. Running it again replaces
// files with the same name, so you can add the macOS and Linux installers later from those machines.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const pkg = require(path.join(ROOT, 'package.json'));
const [, OWNER, REPO] = pkg.repository.url.match(/github\.com\/([^/]+)\/([^/.]+)/);
const FILES = ['Calmic-Setup.exe', 'Calmic.pkg', 'Calmic.AppImage', 'Calmic.deb'];
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;

function fail(message) {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

async function github(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'calmic-release-script',
      ...options.headers,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) fail(`GitHub answered ${res.status} for ${url}:\n  ${await res.text()}`);
  return res.status === 204 ? {} : res.json();
}

function releaseNotes(version) {
  try {
    const { versions } = JSON.parse(fs.readFileSync(path.join(ROOT, 'website', 'changelog.json'), 'utf8'));
    const entry = versions.find((v) => v.version.replace(/^v/, '') === version);
    if (entry) return [`## ${entry.title}`, '', ...entry.changes.map((c) => `- ${c}`)].join('\n');
  } catch {
    /* no changelog entry: GitHub shows an empty description */
  }
  console.warn(`  ! No entry for ${version} in website/changelog.json; the release has no notes.`);
  return '';
}

async function main() {
  if (!token) {
    fail(
      'Set GH_TOKEN first: a GitHub token with "Contents: Read and write" on the Calmic repository.\n' +
        '  Create one at https://github.com/settings/personal-access-tokens/new, then run:\n' +
        '    PowerShell:  $env:GH_TOKEN = "<token>"; npm run publish:release',
    );
  }
  const version = pkg.version;
  const tag = `v${version}`;
  const files = FILES.map((name) => path.join(ROOT, 'release', name)).filter((f) => fs.existsSync(f));
  if (!files.length) fail('No installers in release/. Build them first, e.g. npm run dist:win');

  let release = await github(`${API}/releases/tags/${tag}`);
  if (release) {
    console.log(`  • Release ${tag} exists, updating its files`);
  } else {
    const repo = await github(API);
    if (!repo) fail(`Repository ${OWNER}/${REPO} not found, or the token can't see it.`);
    release = await github(`${API}/releases`, {
      method: 'POST',
      body: JSON.stringify({
        tag_name: tag,
        target_commitish: repo.default_branch,
        name: `Calmic ${version}`,
        body: releaseNotes(version),
        prerelease: version.includes('-'),
        make_latest: version.includes('-') ? 'false' : 'true',
      }),
    });
    console.log(`  • Created release ${tag}`);
  }

  for (const file of files) {
    const name = path.basename(file);
    const old = release.assets.find((a) => a.name === name);
    if (old) await github(`${API}/releases/assets/${old.id}`, { method: 'DELETE' });
    const data = fs.readFileSync(file);
    process.stdout.write(`  • Uploading ${name} (${(data.length / 1048576).toFixed(1)} MB)… `);
    const uploadUrl = release.upload_url.replace(/\{.*\}$/, '') + `?name=${encodeURIComponent(name)}`;
    await github(uploadUrl, { method: 'POST', body: data, headers: { 'Content-Type': 'application/octet-stream' } });
    console.log('done');
  }
  console.log(`\n  Published: ${release.html_url}\n  The website download buttons now point at these files.\n`);
}

main().catch((err) => fail(err.stack || String(err)));
