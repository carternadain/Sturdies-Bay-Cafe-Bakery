/* What makes the page one continuous journey: every scene reports how far through it you are (--p,
   0 to 1), and styles.css uses that to melt one scene into the next. The menu turns light or dark
   to suit whatever is behind it.

   data-dark="a,b"  the part of the scene (in --p) that is dark behind the menu
   data-clear="p"   from this point the phone's top bar goes see-through (before it, text is still sliding under)
   data-in="a,b"    a menu photo slides in between these points (in the menu's --v, 0 to 315, see styles.css)
   data-join="k"    the scene pins on top of the one before and fades in over the first 1/k of its scroll */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, clamp = x => Math.min(1, Math.max(0, x));
  const rail = document.querySelector('.rail');
  const scenes = [...document.querySelectorAll('.scene')].map(el => ({
    el, stage: el.querySelector('.reel-stage') || el.firstElementChild, at: -1, join: still ? 0 : +el.dataset.join || 0, clear: +(el.dataset.clear || 0), dark: (el.dataset.dark || '2,2').split(',').map(Number),
    under: !still && el.nextElementSibling?.dataset.join
  }));
  /* The menu marks the section you are in: the last one to have reached the top part of the screen (and faded in). */
  const parts = [...document.querySelectorAll('main > section')].map(el => ({ el, scene: scenes.find(s => s.el === el), link: rail.querySelector(`.rail-nav a[href="#${el.id}"]`) }));
  let here = null;
  function mark(vh) {
    const now = parts.filter(({ el, scene }) => el.getBoundingClientRect().top <= vh * .3 && !(scene && scene.join && scene.at * scene.join < .5)).pop();
    if (now === here) return; here = now;
    parts.forEach(p => p.link && (p === now ? p.link.setAttribute('aria-current', 'true') : p.link.removeAttribute('aria-current')));
  }
  /* Menu photos: only the one sliding in needs its soft edge, and one that is out of sight is not drawn at all. */
  const photos = still ? [] : [...document.querySelectorAll('.menu-photo')].map(el => ({ el, span: el.dataset.in.split(',').map(Number) }));
  function show(v) {
    const shown = photos.map(({ span: [a, b] }) => clamp((v - a) / (b - a)));
    photos.forEach(({ el }, i) => {
      el.style.setProperty('--r', shown[i].toFixed(4));
      el.classList.toggle('settled', shown[i] === 1); el.classList.toggle('unseen', shown[i] === 0 || shown[i + 1] === 1);
    });
  }
  let running = false, last = 0;
  function tick(now) {
    const dt = Math.min(60, now - (last || now - 16)), vh = innerHeight; last = now;
    let moving = false, over = false, dark = false, low = false;
    for (const s of scenes) {
      const r = s.el.getBoundingClientRect(), run = r.height - s.stage.offsetHeight;
      const goal = run > 1 ? clamp(-r.top / run) : r.top < 0 ? 1 : 0, was = s.at;
      if (r.bottom < -vh || r.top > 2 * vh || was < 0 || Math.abs(goal - was) > .35) s.at = goal;
      else s.at += (goal - s.at) * (1 - Math.exp(-dt / 70));
      if (Math.abs(goal - s.at) < 2e-4) s.at = goal; else moving = true;
      if (s.at !== was) { if (s.el.id === 'menu') show(s.at * 315); s.el.style.setProperty('--p', s.at.toFixed(4)); if (s.under) s.stage.classList.toggle('covered', s.at === 1); }
      const shown = s.at * s.join >= (s.join ? .5 : 0), inDark = still ? s.dark[0] < 1 : s.at >= s.dark[0] && s.at <= s.dark[1];
      if (r.top <= vh * .8 && r.bottom >= vh && shown) low = inDark && !(s.el.id === 'crossing' && s.at > .9);
      if (r.top <= 40 && r.bottom > vh * .45 && shown) { over = still ? s.clear <= 1 : s.at >= s.clear || s.at * s.join > 0 && s.at * s.join < 1; dark = inDark; }
    }
    mark(vh); rail.classList.toggle('over', over); rail.classList.toggle('on-dark', dark); rail.classList.toggle('low-dark', low);
    if (moving) requestAnimationFrame(tick); else { running = false; last = 0; }
  }
  const wake = () => { if (!running) { running = true; requestAnimationFrame(tick); } };
  addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake); addEventListener('load', wake); wake();

  /* The page ends on the chart it started from. */
  const chart = document.getElementById('chart'), tide = document.getElementById('tide');
  const copy = () => { tide.width = chart.width; tide.height = chart.height; tide.getContext('2d').drawImage(chart, 0, 0); };
  new IntersectionObserver(([e]) => { if (e.isIntersecting && chart.width) copy(); }, { rootMargin: '60% 0px' }).observe(tide);
})();
