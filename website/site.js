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
// Until the GitHub API answers (or when it can't be reached), links use GitHub's "latest release"
// address. Files every release carries get a direct download; others open the release page,
// because .../releases/latest/download/<file> would 404 for a file that release doesn't have.
const LATEST_PAGE = `${REPO_URL}/releases/latest`;
const ALWAYS_PUBLISHED = { exe: 'Calmic-Setup.exe' };
const latestLink = (kind) =>
  ALWAYS_PUBLISHED[kind] ? `${REPO_URL}/releases/latest/download/${ALWAYS_PUBLISHED[kind]}` : LATEST_PAGE;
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
      // Before the API answers (or if it fails): GitHub's latest release.
      link.href = latestLink(link.dataset.asset);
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

/** Shows the current version ("v1.2.0") in the hero and the Download section. */
function showVersion(version) {
  const v = `v${bare(version)}`;
  $('heroPillText').textContent = `${v} is out · see what’s new`;
  $('downloadSub').textContent = `Current version ${v}. Free for Windows, macOS and Linux.`;
}

function setHero(latest, assets, version) {
  const btn = $('heroDownload');
  const text = $('heroDownloadText');
  if (version) showVersion(version);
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
  btn.href = asset ? asset.url : latestLink(PRIMARY[os]);
  const parts = [];
  if (version) parts.push(`v${bare(version)}`);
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

// Every version is also recorded in changelog.json on this site, so the list (and what changed in
// each version) stays complete even before a release is uploaded or when GitHub can't be reached.
async function loadChangelog() {
  try {
    const res = await fetch('changelog.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    return (await res.json()).versions || [];
  } catch {
    return [];
  }
}

const bare = (tag) => String(tag).replace(/^v/i, '');

function compareVersions(a, b) {
  const pa = a.split(/[.-]/);
  const pb = b.split(/[.-]/);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i];
    const y = pb[i];
    if (x === undefined) return y !== undefined && isNaN(y) ? 1 : -1; // 1.0.0 > 1.0.0-beta
    if (y === undefined) return isNaN(x) ? -1 : 1;
    const nx = Number(x);
    const ny = Number(y);
    if (!isNaN(nx) && !isNaN(ny) && nx !== ny) return nx - ny;
    if (isNaN(nx) || isNaN(ny)) {
      const c = String(x).localeCompare(String(y));
      if (c) return c;
    }
  }
  return 0;
}

/** One row per version: the changelog entry and the GitHub release, whichever exist. */
function mergeVersions(releases, changelog) {
  const byVersion = new Map();
  for (const entry of changelog) byVersion.set(bare(entry.version), { version: bare(entry.version), entry });
  for (const release of releases) {
    const v = bare(release.tag_name);
    byVersion.set(v, { ...(byVersion.get(v) || { version: v }), release });
  }
  return [...byVersion.values()].sort((a, b) => compareVersions(b.version, a.version));
}

function renderRelease(item, tag, githubDown, upcoming) {
  const { version, entry, release } = item;
  const title = el('div', { className: 'release-title' }, el('h3', { text: `Calmic ${version}` }));
  if (tag) title.append(el('span', { className: tag === 'Latest' ? 'tag latest' : 'tag', text: tag }));
  const date = (release && (release.published_at || release.created_at)) || entry?.date;

  const files = el('div', { className: 'release-assets' });
  if (release) {
    const assets = Object.values(assetsOf(release));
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
    if (!assets.length) files.append(el('span', { className: 'release-pending', text: 'Source code only' }));
  } else if (githubDown) {
    files.append(
      el('a', { className: 'asset', href: `${REPO_URL}/releases/tag/v${version}`, target: '_blank', rel: 'noopener' }, icon('i-github'), 'Downloads on GitHub'),
    );
  } else {
    const note = upcoming ? 'Installers are on their way' : 'No installers published for this version';
    files.append(el('span', { className: 'release-pending', text: note }));
  }

  const row = el(
    'article',
    { className: 'release' },
    el(
      'div',
      { className: 'release-name' },
      title,
      date ? el('time', { datetime: date, text: [formatDate(date), entry?.title].filter(Boolean).join(' · ') }) : null,
    ),
    files,
    el('a', {
      className: 'release-notes',
      href: release ? release.html_url : `${REPO_URL}/releases`,
      target: '_blank',
      rel: 'noopener',
      text: 'On GitHub',
    }),
  );
  if (entry?.changes?.length) {
    row.append(el('ul', { className: 'release-changes' }, ...entry.changes.map((c) => el('li', { text: c }))));
  }
  return row;
}

function renderReleases(items, latest, githubDown) {
  const box = $('releases');
  box.replaceChildren();
  if (!items.length) {
    box.append(
      el(
        'div',
        { className: 'release-empty' },
        el('strong', { text: githubDown ? 'Couldn’t load versions right now' : 'No releases yet' }),
        githubDown ? 'GitHub may be busy. ' : 'The first version of Calmic is on its way. ',
        el('a', { href: `${REPO_URL}/releases`, target: '_blank', rel: 'noopener', text: 'See releases on GitHub' }),
        '.',
      ),
    );
    return;
  }
  const rows = items.map((item, i) => {
    // Only a version newer than the latest GitHub release can still be on its way.
    const upcoming = !item.release && (!latest || compareVersions(item.version, latest.tag_name.replace(/^v/, '')) > 0);
    let tag = '';
    if (item.release) tag = item.release === latest ? 'Latest' : item.release.prerelease ? 'Pre-release' : '';
    else if (githubDown) tag = i === 0 ? 'Latest' : '';
    else if (upcoming) tag = 'Coming soon';
    return renderRelease(item, tag, githubDown, upcoming);
  });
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

  const changelogLoad = loadChangelog();
  let data = null;
  try {
    data = await loadGitHub();
  } catch {
    /* GitHub unreachable or rate-limited: fall back to this site's own version list */
  }
  const changelog = await changelogLoad;
  const releases = data ? data.releases : [];
  const latest = releases.find((r) => !r.prerelease) || releases[0];
  renderReleases(mergeVersions(releases, changelog), latest, !data);

  if (!data) {
    // GitHub unreachable: the newest version in this site's changelog is the current one.
    if (changelog[0]) setHero(null, null, changelog[0].version);
    return;
  }
  renderRepo(data.repo, releases);
  if (!latest) {
    setNoRelease();
    return;
  }
  const assets = assetsOf(latest);
  setDownloadLinks(assets);
  setHero(latest, assets, latest.tag_name);
})();
