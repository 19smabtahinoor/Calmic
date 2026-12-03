// Calmic website: OS detection, download links and the version list, all from GitHub Releases.
'use strict';

const REPO = '19smabtahinoor/Calmic';
const REPO_URL = `https://github.com/${REPO}`;
const API = `https://api.github.com/repos/${REPO}`;
const CACHE_KEY = 'calmic.github.v1';
const CACHE_MS = 10 * 60 * 1000;
const SHOWN_AT_FIRST = 5;

// Installer file kinds, by extension. Update files (.blockmap, latest.yml) are skipped.
const KINDS = [
  { key: 'exe', ext: '.exe', os: 'win', label: 'Windows', type: '.exe' },
  { key: 'msi', ext: '.msi', os: 'win', label: 'Windows', type: '.msi' },
  { key: 'pkg', ext: '.pkg', os: 'mac', label: 'macOS', type: '.pkg' },
  { key: 'dmg', ext: '.dmg', os: 'mac', label: 'macOS', type: '.dmg' },
  { key: 'appimage', ext: '.appimage', os: 'linux', label: 'Linux', type: '.AppImage' },
  { key: 'deb', ext: '.deb', os: 'linux', label: 'Linux', type: '.deb' },
  { key: 'rpm', ext: '.rpm', os: 'linux', label: 'Linux', type: '.rpm' },
];
// File names the build produces, used before the GitHub API answers.
const DEFAULT_FILES = { exe: 'Calmic-Setup.exe', pkg: 'Calmic.pkg', appimage: 'Calmic.AppImage', deb: 'Calmic.deb' };
const OS_NAMES = { win: 'Windows', mac: 'macOS', linux: 'Linux' };
const OS_ICONS = { win: 'i-windows', mac: 'i-apple', linux: 'i-linux' };
const PRIMARY = { win: 'exe', mac: 'pkg', linux: 'appimage' };

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- helpers

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const child of children) if (child != null) node.append(child);
  return node;
}

function icon(id, size = 15) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

const kindOf = (name) => KINDS.find((k) => name.toLowerCase().endsWith(k.ext)) || null;
const formatSize = (bytes) => `${(bytes / 1024 / 1024).toFixed(bytes > 100 * 1024 * 1024 ? 0 : 1)} MB`;
const formatDate = (iso) =>
  new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
const formatCount = (n) => new Intl.NumberFormat('en', { notation: n >= 10000 ? 'compact' : 'standard' }).format(n);

function detectOS() {
  const ua = navigator.userAgent;
  const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return null; // phones: no desktop app to offer
  if (/Win/i.test(platform) || /Windows/i.test(ua)) return 'win';
  if (/Mac/i.test(platform) || /Mac OS X/i.test(ua)) return 'mac';
  if (/Linux|X11|CrOS/i.test(platform) || /Linux/i.test(ua)) return 'linux';
  return null;
}

/** Installer assets of a release, keyed by kind. */
function assetsOf(release) {
  const out = {};
  for (const asset of release.assets || []) {
    const kind = kindOf(asset.name);
    if (kind && !out[kind.key]) out[kind.key] = { ...kind, url: asset.browser_download_url, size: asset.size };
  }
  return out;
}

// ---------------------------------------------------------------- GitHub data

async function getJSON(url) {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return res.json();
}

async function loadGitHub() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;
  } catch {
    /* ignore a broken cache */
  }
  const [repo, releases] = await Promise.all([getJSON(API), getJSON(`${API}/releases?per_page=100`)]);
  const data = { repo, releases: (releases || []).filter((r) => !r.draft) };
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* storage full or blocked */
  }
  return data;
}

// ---------------------------------------------------------------- downloads

const os = detectOS();

function setDownloadLinks(assets) {
  document.querySelectorAll('[data-asset]').forEach((link) => {
    const asset = assets && assets[link.dataset.asset];
    if (asset) {
      link.href = asset.url;
      link.removeAttribute('aria-disabled');
    } else if (!assets) {
      // Before the API answers (or if it fails): GitHub's "latest release" link.
      link.href = `${REPO_URL}/releases/latest/download/${DEFAULT_FILES[link.dataset.asset]}`;
    } else {
      link.href = `${REPO_URL}/releases`;
      link.setAttribute('aria-disabled', 'true');
    }
  });
  document.querySelectorAll('[data-size]').forEach((span) => {
    const asset = assets && assets[span.dataset.size];
    span.textContent = asset ? formatSize(asset.size) : '';
  });
}

function setHero(latest, assets) {
  const btn = $('heroDownload');
  const text = $('heroDownloadText');
  if (latest) {
    $('heroPillText').textContent = `Version ${latest.tag_name.replace(/^v/, '')} is out`;
  }
  if (!os) {
    text.textContent = 'Download Calmic';
    btn.href = '#download';
    return;
  }
  $('heroIcon').firstElementChild.setAttribute('href', `#${OS_ICONS[os]}`);
  const asset = assets ? assets[PRIMARY[os]] : null;
  if (assets && !asset) {
    text.textContent = 'See all downloads';
    btn.href = '#download';
    return;
  }
  text.textContent = `Download for ${OS_NAMES[os]}`;
  btn.href = asset ? asset.url : `${REPO_URL}/releases/latest/download/${DEFAULT_FILES[PRIMARY[os]]}`;
  const parts = [];
  if (latest) parts.push(`Version ${latest.tag_name.replace(/^v/, '')}`);
  if (asset) parts.push(formatSize(asset.size));
  parts.push('Free and open source');
  $('heroMeta').textContent = parts.join(' · ');
}

function setNoRelease() {
  $('heroPillText').textContent = 'First release coming soon';
  $('heroDownloadText').textContent = 'Watch on GitHub';
  $('heroDownload').href = REPO_URL;
  $('heroIcon').firstElementChild.setAttribute('href', '#i-github');
  $('heroMeta').textContent = 'Windows, macOS and Linux · Free and open source';
  $('downloadSub').textContent = 'The first release is on its way. Star the repository to hear when it lands.';
  document.querySelectorAll('[data-asset]').forEach((link) => {
    link.href = `${REPO_URL}/releases`;
    link.setAttribute('aria-disabled', 'true');
  });
}

// ---------------------------------------------------------------- versions

function renderRelease(release, isLatest) {
  const assets = Object.values(assetsOf(release));
  const title = el('div', { className: 'release-title' }, el('h3', { text: release.name || release.tag_name }));
  if (isLatest) title.append(el('span', { className: 'tag latest', text: 'Latest' }));
  else if (release.prerelease) title.append(el('span', { className: 'tag', text: 'Pre-release' }));

  const files = el('div', { className: 'release-assets' });
  for (const a of assets) {
    files.append(
      el(
        'a',
        { className: 'asset', href: a.url, title: `Download for ${a.label} (${a.type})`, 'aria-label': `Download for ${a.label} (${a.type}), ${formatSize(a.size)}` },
        icon(OS_ICONS[a.os]),
        a.type,
        el('small', { text: formatSize(a.size) }),
      ),
    );
  }
  if (!assets.length) files.append(el('span', { className: 'release-notes', text: 'Source code only' }));

  return el(
    'article',
    { className: 'release' },
    el(
      'div',
      { className: 'release-name' },
      title,
      el('time', { datetime: release.published_at || release.created_at, text: formatDate(release.published_at || release.created_at) }),
    ),
    files,
    el('a', { className: 'release-notes', href: release.html_url, target: '_blank', rel: 'noopener', text: 'Release notes' }),
  );
}

function renderReleases(releases, latest) {
  const box = $('releases');
  box.replaceChildren();
  if (!releases.length) {
    box.append(
      el(
        'div',
        { className: 'release-empty' },
        el('strong', { text: 'No releases yet' }),
        'The first version of Calmic is on its way. ',
        el('a', { href: REPO_URL, target: '_blank', rel: 'noopener', text: 'Watch the repository' }),
        ' to be told when it is out.',
      ),
    );
    return;
  }
  const rows = releases.map((r) => renderRelease(r, r === latest));
  rows.forEach((row, i) => {
    if (i >= SHOWN_AT_FIRST) row.hidden = true;
    box.append(row);
  });
  const more = $('showAll');
  if (rows.length > SHOWN_AT_FIRST) {
    more.hidden = false;
    more.textContent = `Show all ${rows.length} versions`;
    more.onclick = () => {
      rows.forEach((row) => (row.hidden = false));
      more.hidden = true;
    };
  }
}

function renderError() {
  $('releases').replaceChildren(
    el(
      'div',
      { className: 'release-empty' },
      el('strong', { text: 'Couldn’t load versions right now' }),
      'GitHub may be busy. ',
      el('a', { href: `${REPO_URL}/releases`, target: '_blank', rel: 'noopener', text: 'See all versions on GitHub' }),
      '.',
    ),
  );
}

// ---------------------------------------------------------------- repository stats

function renderRepo(repo, releases) {
  if (!repo) return;
  $('statStars').textContent = formatCount(repo.stargazers_count);
  const stars = $('headerStars');
  stars.textContent = formatCount(repo.stargazers_count);
  stars.hidden = false;
  if (repo.license && repo.license.spdx_id && repo.license.spdx_id !== 'NOASSERTION') {
    $('statLicense').textContent = repo.license.spdx_id;
  }
  const downloads = releases.reduce(
    (sum, r) => sum + (r.assets || []).filter((a) => kindOf(a.name)).reduce((s, a) => s + a.download_count, 0),
    0,
  );
  $('statDownloads').textContent = formatCount(downloads);
}

// ---------------------------------------------------------------- start

(async function init() {
  $('year').textContent = new Date().getFullYear();
  if (os) document.querySelector(`.platform[data-os="${os}"]`)?.classList.add('is-current');
  setDownloadLinks(null);
  setHero(null, null);

  let data;
  try {
    data = await loadGitHub();
  } catch {
    renderError();
    return;
  }
  const { repo, releases } = data;
  renderRepo(repo, releases);

  const latest = releases.find((r) => !r.prerelease) || releases[0];
  renderReleases(releases, latest);
  if (!latest) {
    setNoRelease();
    return;
  }
  const assets = assetsOf(latest);
  setDownloadLinks(assets);
  setHero(latest, assets);
})();
