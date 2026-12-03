(() => {
  'use strict';

  // ------------------------------------------------------------------ repository
  // On GitHub Pages the address is https://OWNER.github.io/REPO/, so the
  // repository is read from the URL. Set FALLBACK_REPO for other hosting.
  const FALLBACK_REPO = '';
  const repo = (() => {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (m) {
      const name = location.pathname.split('/').filter(Boolean)[0];
      return `${m[1]}/${name || `${m[1]}.github.io`}`;
    }
    return FALLBACK_REPO;
  })();
  const repoUrl = repo ? `https://github.com/${repo}` : '';
  const assetUrl = (file) => (repo ? `${repoUrl}/releases/latest/download/${file}` : '#setup');

  // ------------------------------------------------------------------ OS detection
  const OS = {
    win: { label: 'Windows', asset: 'Calmic-Setup.exe', note: 'Free for Windows 10 and 11.' },
    mac: { label: 'macOS', asset: 'Calmic.dmg', note: 'Free for Macs with Apple silicon or Intel.' },
    linux: { label: 'Linux', asset: 'Calmic.AppImage', note: 'Free AppImage for any 64-bit distribution.' },
  };

  function detectOs() {
    const p = `${navigator.userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent}`;
    if (/android|iphone|ipad/i.test(p)) return null; // phones and tablets
    if (/mac/i.test(p)) return 'mac';
    if (/linux|x11|cros/i.test(p)) return 'linux';
    return 'win';
  }

  const detected = detectOs();
  const primaryOs = detected || 'win';

  const primary = document.getElementById('primaryDownload');
  const primaryNote = document.getElementById('primaryNote');
  const otherOs = document.getElementById('otherOs');

  if (detected) {
    primary.textContent = `Download for ${OS[primaryOs].label}`;
    primary.href = assetUrl(OS[primaryOs].asset);
    primaryNote.textContent = OS[primaryOs].note;
  } else {
    primary.textContent = 'See downloads';
    primary.href = '#setup';
    primaryNote.textContent = 'ClearVoice is a desktop app. Open this page on your computer to install it.';
  }

  const others = Object.keys(OS).filter((k) => k !== primaryOs || !detected);
  otherOs.append(detected ? 'Also for ' : 'Available for ');
  others.forEach((k, i) => {
    const a = document.createElement('a');
    a.href = '#setup';
    a.textContent = OS[k].label;
    a.addEventListener('click', () => selectTab(k));
    otherOs.append(a);
    if (i < others.length - 2) otherOs.append(', ');
    else if (i === others.length - 2) otherOs.append(' and ');
  });
  otherOs.append('.');

  for (const a of document.querySelectorAll('[data-asset]')) a.href = assetUrl(a.dataset.asset);

  const source = document.getElementById('sourceLink');
  if (repoUrl) source.href = repoUrl;
  else source.hidden = true;

  if (primaryOs === 'mac') document.getElementById('shortcutKey').textContent = '⌘+Option+N';

  // ------------------------------------------------------------------ tabs
  const tabs = [...document.querySelectorAll('[role="tab"]')];

  function selectTab(os) {
    for (const tab of tabs) {
      const on = tab.dataset.os === os;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
    }
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab.dataset.os));
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      selectTab(next.dataset.os);
      next.focus();
    });
  });
  selectTab(primaryOs);

  // ------------------------------------------------------------------ latest release
  const releaseInfo = document.getElementById('releaseInfo');
  if (!repo) {
    releaseInfo.textContent = 'Download links appear once the site is published on GitHub Pages.';
  } else {
    fetch(`https://api.github.com/repos/${repo}/releases/latest`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((rel) => {
        const date = new Date(rel.published_at).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        releaseInfo.textContent = `Latest version ${rel.tag_name}, released ${date}. `;
        const notes = document.createElement('a');
        notes.href = rel.html_url;
        notes.textContent = 'See what changed';
        releaseInfo.append(notes);
      })
      .catch(() => {
        releaseInfo.textContent =
          'The first release is still being built. Downloads will work in a few minutes.';
      });
  }

  // ------------------------------------------------------------------ the waveform compare
  const canvas = document.getElementById('wave');
  const stage = document.getElementById('stage');
  const handle = document.getElementById('handle');
  const range = document.getElementById('compareRange');
  const ctx = canvas.getContext('2d');
  const styles = getComputedStyle(document.documentElement);
  const INK = styles.getPropertyValue('--ink').trim();
  const NOISE = styles.getPropertyValue('--noise').trim();
  const TEAL = styles.getPropertyValue('--teal').trim();

  // Deterministic random numbers so the picture is the same on every visit.
  function rng(seed) {
    return () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // One "recording": speech made of words and pauses, plus room noise.
  function makeSignal(count) {
    const rand = rng(7);
    const speech = new Float32Array(count);
    let i = Math.floor(count * 0.04);
    while (i < count) {
      const wordLen = Math.floor(count * (0.025 + rand() * 0.05));
      const loud = 0.45 + rand() * 0.5;
      for (let k = 0; k < wordLen && i + k < count; k++) {
        const t = k / wordLen;
        const env = Math.sin(Math.PI * t) ** 0.6;
        const syllables = 0.55 + 0.45 * Math.abs(Math.sin(t * Math.PI * (2 + Math.floor(rand() * 3))));
        speech[i + k] = loud * env * syllables * (0.75 + rand() * 0.25);
      }
      // Short gaps between words, longer pauses between phrases.
      i += wordLen + Math.floor(count * (rand() < 0.25 ? 0.06 + rand() * 0.05 : 0.008 + rand() * 0.02));
    }
    const noisy = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      const fan = 0.2 + rand() * 0.16;
      const typing = rand() < 0.035 ? 0.3 + rand() * 0.35 : 0;
      noisy[k] = Math.min(1, Math.max(speech[k], fan + typing) + speech[k] * 0.25);
    }
    return { speech, noisy };
  }

  let bars = { speech: new Float32Array(0), noisy: new Float32Array(0) };
  let split = 0.5;
  const BAR = 3;
  const GAP = 2;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bars = makeSignal(Math.ceil(w / (BAR + GAP)));
    draw();
  }

  function draw() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const mid = h / 2;
    const maxH = h * 0.42;
    const splitX = w * split;
    ctx.clearRect(0, 0, w, h);

    for (let i = 0; i < bars.noisy.length; i++) {
      const x = i * (BAR + GAP);
      if (x + BAR <= splitX) {
        // Noisy side: speech in ink, the noise floor in grey.
        const n = bars.noisy[i] * maxH;
        const s = bars.speech[i] * maxH;
        ctx.fillStyle = NOISE;
        ctx.fillRect(x, mid - n, BAR, n * 2);
        if (s > 0) {
          ctx.fillStyle = INK;
          ctx.fillRect(x, mid - s, BAR, s * 2);
        }
      } else {
        // Clean side: only the voice, with a flat line where there is silence.
        const s = bars.speech[i] * maxH;
        ctx.fillStyle = TEAL;
        ctx.fillRect(x, mid - Math.max(s, 0.75), BAR, Math.max(s * 2, 1.5));
      }
    }
    handle.style.left = `${split * 100}%`;
  }

  function setSplit(value) {
    split = Math.min(1, Math.max(0, value));
    range.value = String(Math.round(split * 100));
    draw();
  }

  range.addEventListener('input', () => {
    intro.cancelled = true;
    setSplit(Number(range.value) / 100);
  });
  new ResizeObserver(resize).observe(stage);

  // One introductory sweep: the divider glides across and reveals the clean voice.
  const intro = { cancelled: false };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduceMotion) {
    const from = 0.94;
    const to = 0.5;
    const start = performance.now() + 500;
    const duration = 1600;
    setSplit(from);
    const tick = (now) => {
      if (intro.cancelled) return;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - (1 - t) ** 3;
      setSplit(from + (to - from) * eased);
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
})();
