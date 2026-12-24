/* The ferry crossing: a flight over the real islands that moves as you scroll.
   The frames in images/crossing/ were rendered in Blender from satellite photos and terrain data.
   wide/ is for computers and tablets, tall/ is for phones held upright.
   tracks.json says where each label sits in every frame. */
(() => {
  const section = document.getElementById('crossing');
  if (!section) return;
  const stage = section.querySelector('.crossing-stage'), canvas = section.querySelector('canvas'), ctx = canvas.getContext('2d');
  const steps = [...section.querySelectorAll('.crossing-text li')], marks = [...section.querySelectorAll('.mark')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SETS = { wide: { count: 80, w: 1280, h: 720 }, tall: { count: 64, w: 576, h: 1024 } };
  const DIR = 'images/crossing/';
  let set, name, frames = [], tracks = null, loading = false, near = false, running = false, shown = -1, last = 0, moved = 0, drawn = '';

  if (still) section.classList.add('is-still');

  const pick = () => (canvas.clientWidth / canvas.clientHeight < .85 ? 'tall' : 'wide');
  const progress = () => {
    if (still) return 1;
    const r = section.getBoundingClientRect();
    return Math.min(1, Math.max(0, ((parseFloat(getComputedStyle(stage).top) || 0) - r.top) / (section.offsetHeight - stage.offsetHeight)));
  };

  /* Every 16th frame first, then the gaps, so there is always something close to show. */
  function order(n) {
    const out = new Set(still ? [n - 1] : [Math.round(progress() * (n - 1)), 0, n - 1]);
    if (!still) for (const step of navigator.connection?.saveData ? [16, 8, 4] : [16, 8, 4, 2, 1]) for (let i = 0; i < n; i += step) out.add(i);
    return [...out];
  }
  async function load() {
    const want = pick();
    if (want === name) return;
    name = want; set = SETS[name]; frames = []; drawn = '';
    const mine = frames, queue = order(set.count), dir = DIR + name + '/';
    const worker = async () => {
      while (queue.length && mine === frames) {
        const i = queue.shift(), img = new Image();
        img.src = dir + String(i).padStart(3, '0') + '.webp';
        try { await img.decode(); mine[i] = img; if (mine === frames) { drawn = ''; start(); } } catch { /* a missing frame is skipped */ }
      }
    };
    for (let k = 0; k < 6; k++) worker();
  }

  const nearest = i => { for (let d = 0; d < set.count; d++) { if (frames[i - d]) return i - d; if (frames[i + d]) return i + d; } return -1; };

  function draw(f) {
    const a = nearest(Math.floor(f)); if (a < 0) return;
    const mix = a === Math.floor(f) && frames[a + 1] ? f - a : 0;
    const dpr = Math.min(devicePixelRatio || 1, 2), cw = canvas.clientWidth, ch = canvas.clientHeight;
    const scale = Math.max(cw / set.w, ch / set.h), w = set.w * scale, h = set.h * scale, x = (cw - w) / 2, y = (ch - h) / 2;
    const key = [a, mix.toFixed(2), cw, ch, dpr].join();
    if (key === drawn) return; drawn = key;
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 1; ctx.drawImage(frames[a], x, y, w, h);
    if (mix > .02) { ctx.globalAlpha = mix; ctx.drawImage(frames[a + 1], x, y, w, h); }
    canvas.classList.add('ready');
    const floor = steps[1].parentNode.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top + 6;   // labels stay below the caption
    if (tracks) for (const m of marks) {
      const t = tracks[name][m.dataset.at], p = t[a], q = t[Math.min(a + 1, t.length - 1)];
      const px = x + (p[0] + (q[0] - p[0]) * mix) * w, py = y + (p[1] + (q[1] - p[1]) * mix) * h, [from, to] = m.dataset.show.split(',').map(Number);
      const at = a + mix, on = at / (set.count - 1) >= from && at / (set.count - 1) <= to && px > 12 && px + m.offsetWidth < cw - 8 && py - m.offsetHeight > floor && py < ch - 12;
      m.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`; m.classList.toggle('on', on);
    }
  }

  function tick(now) {
    if (!near) { running = false; return; }
    const dt = Math.min(.05, (now - last) / 1000 || .016), p = progress(); last = now;
    let goal = p * (set.count - 1);
    if (shown < 0 || still) shown = goal;
    if (Math.abs(goal - shown) > .6) moved = now;
    if (now - moved > 120) goal = Math.round(goal);        // rest on a whole frame, so it is sharp when you stop
    shown += (goal - shown) * (1 - Math.exp(-dt * 9));
    if (Math.abs(goal - shown) < .01) shown = goal;
    draw(shown);
    const s = shown / (set.count - 1);
    steps.forEach((li, i) => li.classList.toggle('on', i === (s < .34 ? 0 : s < .84 ? 1 : 2)));
    if (shown === goal && now - moved > 200) { running = false; return; }
    requestAnimationFrame(tick);
  }
  function start() { if (near && set && !running) { running = true; last = moved = performance.now(); requestAnimationFrame(tick); } }

  new IntersectionObserver((e, me) => {
    if (!e[0].isIntersecting || loading) return;
    loading = true; me.disconnect(); load();
    fetch(DIR + 'tracks.json').then(r => r.json()).then(t => { tracks = t; drawn = ''; start(); }).catch(() => {});
  }, { rootMargin: '150% 0px' }).observe(section);
  new IntersectionObserver(e => { near = e[0].isIntersecting; start(); }).observe(stage);
  addEventListener('scroll', start, { passive: true });
  addEventListener('resize', () => { if (loading) load(); drawn = ''; start(); });
})();
