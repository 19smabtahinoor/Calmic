// Calmic website motion: scroll reveals and the animated "noise to calm" wave in the hero.
'use strict';

(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- scroll reveal

  const items = [...document.querySelectorAll('.reveal')];
  // Cards in the same row appear one after another.
  for (const el of items) {
    const siblings = [...el.parentElement.children].filter((c) => c.classList.contains('reveal'));
    el.style.setProperty('--stagger', `${Math.min(siblings.indexOf(el), 5) * 80}ms`);
  }
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    items.forEach((el) => io.observe(el));
  }

  // ---------------------------------------------------------------- hero wave

  const canvas = document.getElementById('heroWave');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // A few out-of-tune partials make the left side look like room noise.
  const partials = [
    { f: 19, a: 0.42, s: 5.1 },
    { f: 37, a: 0.3, s: -7.3 },
    { f: 61, a: 0.22, s: 9.7 },
    { f: 97, a: 0.14, s: -12.9 },
  ];

  let width = 0;
  let height = 0;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(time) {
    const t = time / 1000;
    ctx.clearRect(0, 0, width, height);
    const mid = height / 2;
    const amp = height * 0.44;

    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#4a4a4a');
    gradient.addColorStop(0.5, '#9a9a9a');
    gradient.addColorStop(1, '#ffffff');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const steps = Math.max(120, Math.round(width / 1.5));
    for (let i = 0; i <= steps; i++) {
      const x = i / steps;
      // Noise fades out through the middle, a clean voice-like wave fades in.
      const noiseEnv = 1 - smooth(0.32, 0.6, x);
      const voiceEnv = smooth(0.45, 0.68, x);
      let noise = 0;
      for (const p of partials) noise += p.a * Math.sin(2 * Math.PI * p.f * x + t * p.s);
      noise += (Math.sin(x * 977 + t * 31) * Math.sin(x * 431 - t * 17)) * 0.25;
      const voice = 0.55 * Math.sin(2 * Math.PI * 4 * x - t * 2.2) * (0.75 + 0.25 * Math.sin(t * 1.3 + x * 6));
      const y = mid - amp * (noise * noiseEnv + voice * voiceEnv) * 0.9;
      if (i === 0) ctx.moveTo(0, y);
      else ctx.lineTo(x * width, y);
    }
    ctx.stroke();
  }

  let visible = true;
  let frame = 0;
  function loop(time) {
    if (visible) draw(time);
    frame = requestAnimationFrame(loop);
  }

  resize();
  new ResizeObserver(() => {
    resize();
    draw(performance.now());
  }).observe(canvas);

  if (reduced) {
    draw(0);
    return;
  }
  // Only animate while the wave is on screen.
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(canvas);
  frame = requestAnimationFrame(loop);
})();
