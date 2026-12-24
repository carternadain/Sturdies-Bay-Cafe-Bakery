/* The pictures that play as you scroll (coffee, sandwich, cup, bun, whales).

   Each canvas has a folder in images/reel/ (data-reel, on it or on its section) with one picture per step,
   info.json, and motion.webp: small maps of where each spot was in the picture before (top half) and will be
   in the one after (bottom half). The graphics chip uses those to slide the two nearest pictures into line,
   so the movement is continuous. A folder can hold a second set, front/, drawn on top with maps of its own:
   the coffee cup is one, so its edge can never drag the beans behind it. Without WebGL the nearest picture
   shows; with reduced motion, one still. */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const upright = matchMedia('(max-aspect-ratio: 1/1)');
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const VERT = `attribute vec2 p; varying vec2 v; void main() { v = p * .5 + .5; gl_Position = vec4(p, 0, 1); }`;
  const FRAG = `precision highp float;
    varying vec2 v; uniform sampler2D a, b, motion; uniform float t; uniform vec4 fit, cell, boxA, boxB; uniform vec2 reach, half_;
    float inside(vec2 p) { vec2 e = min(p, 1. - p); return clamp(min(e.x, e.y) * 50. + .5, .001, 1.); }
    void main() {
      vec2 q = fit.xy + vec2(v.x, 1. - v.y) * fit.zw;
      if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) { gl_FragColor = vec4(0); return; }
      // where this spot was in the picture before (A) and will be in the one after (B); .b is 0 where it is hidden there
      vec2 c = cell.xy + clamp(q, half_, 1. - half_) * cell.zw;
      vec3 A = texture2D(motion, c).rgb, B = texture2D(motion, c + vec2(0, .5)).rgb;
      vec2 pa = q + (A.rg * 255. - 128.) / 127. * reach * 2. * t, pb = q + (B.rg * 255. - 128.) / 127. * reach * 2. * (1. - t);
      float u = min(1., min(t, 1. - t) * 8.), wa = (1. - t) * mix(1., (A.b + .005) * inside(pa), u), wb = t * mix(1., (B.b + .005) * inside(pb), u);
      gl_FragColor = (texture2D(a, (pa - boxA.xy) / boxA.zw) * wa + texture2D(b, (pb - boxB.xy) / boxB.zw) * wb) / (wa + wb);
    }`;

  document.querySelectorAll('.reel canvas').forEach(canvas => {
    const section = canvas.closest('.reel'), stage = canvas.closest('.reel-stage'), set = { ...section.dataset, ...canvas.dataset };
    const beats = [...section.querySelectorAll('[data-show]')].map(el => ({ el, r: el.dataset.show.split(',').map(Number) }));
    const contain = set.fit === 'contain', rest = +(set.still || 1);
    // data-path says which picture belongs to which point of the scroll: "scroll:picture, ...", both 0 to 1
    const path = (set.path || '0:0,1:1').split(',').map(k => k.split(':').map(Number));
    const along = p => { let k = 0; while (k < path.length - 2 && p > path[k + 1][0]) k++; const [a, b] = [path[k], path[k + 1]]; return a[1] + (b[1] - a[1]) * clamp((p - a[0]) / (b[0] - a[0])); };
    if (still) section.classList.add('is-still');

    let dir = '', info = null, layers = [], gl = null, ctx = null, u = null, drawn = '';
    let near = false, running = false, at = -1, last = 0, cw = 0, ch = 0, turn = 0, dirty = true, quality = 1, slow = 0;

    /* ---------- Loading ---------- */
    // a layer: one set of pictures (packed, unpacked, on the graphics chip) with its motion maps; boxes says which part of the view each one covers
    const layer = (dir, range, boxes) => ({ dir, range, boxes, blobs: [], ready: new Map(), waiting: new Set(), tex: null, held: [-1, -1] });
    async function open() {
      const next = 'images/reel/' + set.reel + (set.tall !== undefined && upright.matches ? '-tall/' : '/');
      if (next === dir) return;
      const mine = ++turn; dir = next; info = null; drawn = '';
      layers.forEach(l => { l.ready.forEach(p => p.close && p.close()); if (u && l.tex) l.tex.forEach(t => gl.deleteTexture(t)); }); layers = [];
      try {
        const I = await fetch(dir + 'info.json').then(r => r.ok ? r.json() : Promise.reject());
        if (mine !== turn) return;
        const mines = [layer(dir, I.range)]; if (I.front) mines.push(layer(dir + 'front/', I.front, I.boxes));
        const pick = Math.round(rest * (I.n - 1));
        if (still) { await Promise.all(mines.map(l => grab(l, pick, mine))); if (mine === turn) { layers = mines; info = I; ctx = canvas.getContext('2d'); measure(); dirty = true; wake(); } return; }
        const maps = await Promise.all(mines.map(l => fetch(l.dir + 'motion.webp').then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))));
        if (mine !== turn) return;
        layers = mines; info = I; if (!ctx) start(maps); measure();
        // coarse to fine, nearest first, so there is something to show within a few files
        const order = [], from = Math.round(along(at < 0 ? 0 : at) * (I.n - 1));
        for (const k of [8, 4, 2, 1]) for (let i = 0; i < I.n; i++) if ((i % k === 0 || i === I.n - 1) && !order.includes(i)) order.push(i);
        order.sort((x, y) => (x === from ? -1 : y === from ? 1 : 0));
        await Promise.all(Array.from({ length: 6 }, async () => { while (order.length && mine === turn) { const i = order.shift(); await Promise.all(mines.map(l => grab(l, i, mine))); } }));
      } catch (e) { if (mine === turn) dir = ''; }        // try again next time it comes near
    }
    async function grab(l, i, mine) {
      for (let go = 0; go < 3; go++) {
        try {
          const r = await fetch(l.dir + String(i).padStart(3, '0') + '.webp'); if (!r.ok) throw 0;
          const b = await r.blob(); if (mine === turn) { l.blobs[i] = b; dirty = true; wake(); } return;
        } catch (e) { await new Promise(r => setTimeout(r, 400 * (go + 1))); }
      }
    }
    /* Only a few pictures around the current one are kept unpacked, to stay light on phones. */
    function unpack(l, i) {
      if (!l.blobs[i] || l.ready.has(i) || l.waiting.has(i)) return;
      const mine = turn; l.waiting.add(i);
      createImageBitmap(l.blobs[i]).then(p => { if (mine !== turn) return p.close(); l.waiting.delete(i); l.ready.set(i, p); dirty = true; wake(); }, () => l.waiting.delete(i));
    }

    /* ---------- Drawing ---------- */
    function start(maps) {
      if (u) return maps.forEach((m, k) => textures(layers[k], m));
      if (!gl && !(gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'high-performance' }))) { gl = null; ctx = canvas.getContext('2d'); return; }
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      u = {}; for (const n of ['a', 'b', 'motion', 't', 'fit', 'cell', 'boxA', 'boxB', 'reach', 'half_']) u[n] = gl.getUniformLocation(p, n);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(u.a, 0); gl.uniform1i(u.b, 1); gl.uniform1i(u.motion, 2);
      maps.forEach((m, k) => textures(layers[k], m));
    }
    function textures(l, map) {
      l.held = [-1, -1]; l.tex = [0, 1, 2].map(i => {
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        return t;
      });
      put(l, 2, map);
    }
    const put = (l, unit, pic) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, l.tex[unit]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); u = null; });
    canvas.addEventListener('webglcontextrestored', () => { dir = ''; open(); });

    function measure() {
      if (!info) return;
      // no more pixels than the picture has, and fewer on a device that can't keep up
      const r = canvas.getBoundingClientRect(), sharp = (contain ? Math.max : Math.min)(info.w / r.width, info.h / r.height) * 1.1, dpr = Math.min(devicePixelRatio || 1, 2, sharp) * quality;
      const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (w !== cw || h !== ch) { cw = canvas.width = w; ch = canvas.height = h; dirty = true; drawn = ''; }
    }
    function fit() {                                     // which part of the picture fills the canvas
      const s = (contain ? Math.max : Math.min)(cw / ch / (info.w / info.h), 1), w = s, h = s / (cw / ch / (info.w / info.h));
      return [(1 - w) / 2, (1 - h) / 2, w, h];
    }
    const WHOLE = [0, 0, 1, 1], boxOf = (l, k) => l.boxes ? l.boxes[k] : WHOLE;
    function paint(p) {
      if (!info || !cw || (!u && !ctx)) return;
      const f = along(p) * (info.n - 1), i = Math.min(info.n - 2, Math.floor(f)), t = f - i, here = Math.round(f);
      for (const l of layers) {
        for (const k of still ? [Math.round(rest * (info.n - 1))] : [i, i + 1, i + 2, i - 1, i + 3, i - 2]) if (k >= 0 && k < info.n) unpack(l, k);
        l.ready.forEach((pic, k) => { if (Math.abs(k - here) > 5 && l.ready.size > 8) { pic.close && pic.close(); l.ready.delete(k); } });
      }
      const has = k => layers.every(l => l.ready.has(k));
      let A = i, B = i + 1, mix = t;
      if (!has(A) || !has(B)) {                          // not here yet: hold the closest one that is
        let best = -1; layers[0].ready.forEach((_, k) => { if (has(k) && (best < 0 || Math.abs(k - f) < Math.abs(best - f))) best = k; });
        if (best < 0) return; A = B = best; mix = 0;
      }
      const now = [A, B, mix, cw, ch].join(); if (now === drawn) return; drawn = now;      // nothing moved
      const F = fit();
      if (ctx) {
        ctx.clearRect(0, 0, cw, ch);
        for (const l of layers) { const k = mix > .5 ? B : A, b = boxOf(l, k), w = cw / F[2], h = ch / F[3]; ctx.drawImage(l.ready.get(k), (b[0] - F[0]) * w, (b[1] - F[1]) * h, b[2] * w, b[3] * h); }
      } else {
        gl.viewport(0, 0, cw, ch); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(u.t, mix); gl.uniform4f(u.fit, ...F); gl.uniform2f(u.half_, .5 / info.tw, .5 / info.th);
        gl.uniform4f(u.cell, (A % info.cols) / info.cols, Math.floor(A / info.cols) / info.rows / 2, 1 / info.cols, .5 / info.rows);
        for (const l of layers) {
          l.tex.forEach((x, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x); });
          // a picture already on the chip is reused, whichever slot it is in
          let sa = l.held.indexOf(A), sb = l.held.indexOf(B);
          if (sa < 0) { sa = sb === 0 ? 1 : 0; put(l, sa, l.ready.get(A)); l.held[sa] = A; }
          if (A === B) sb = sa; else if (sb < 0) { sb = 1 - sa; put(l, sb, l.ready.get(B)); l.held[sb] = B; }
          const far = A === B ? 0 : l.range[A]; gl.uniform1i(u.a, sa); gl.uniform1i(u.b, sb); gl.uniform2f(u.reach, far / info.w, far / info.h);
          // only the part of the view this layer can reach is drawn
          const a = boxOf(l, A), b = boxOf(l, B), dx = far / info.w + .002, dy = far / info.h + .002; gl.uniform4f(u.boxA, ...a); gl.uniform4f(u.boxB, ...b);
          const x0 = clamp((Math.min(a[0], b[0]) - dx - F[0]) / F[2]), x1 = clamp((Math.max(a[0] + a[2], b[0] + b[2]) + dx - F[0]) / F[2]), y0 = clamp((Math.min(a[1], b[1]) - dy - F[1]) / F[3]), y1 = clamp((Math.max(a[1] + a[3], b[1] + b[3]) + dy - F[1]) / F[3]);
          gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(x0 * cw), Math.floor((1 - y1) * ch), Math.ceil((x1 - x0) * cw) + 1, Math.ceil((y1 - y0) * ch) + 1);
          gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
        }
      }
      canvas.classList.add('ready');
    }

    /* ---------- Scrolling ---------- */
    const progress = () => { const r = section.getBoundingClientRect(), s = stage.getBoundingClientRect(), pin = parseFloat(getComputedStyle(stage).top) || 0; return clamp((pin - r.top) / Math.max(1, r.height - s.height)); };
    function tick(now) {
      const goal = still ? rest : progress(), gap = now - (last || now - 16), dt = Math.min(60, gap); last = now;
      slow = gap > 28 && gap < 200 ? slow + 1 : Math.max(0, slow - .5);
      if (slow > 12 && quality > .5) { quality = Math.max(.5, quality - .2); slow = 0; measure(); }
      const was = at; at = at < 0 || Math.abs(goal - at) > .35 ? goal : at + (goal - at) * (1 - Math.exp(-dt / 70));
      if (Math.abs(goal - at) < 1e-4) at = goal;
      if (at !== was || dirty) { dirty = false; paint(at); beats.forEach(b => b.el.classList.toggle('on', still || (at >= b.r[0] && at <= b.r[1]))); }
      if (near && (at !== goal || dirty)) requestAnimationFrame(tick); else { running = false; last = 0; }
    }
    function wake() { if (near && !running) { running = true; requestAnimationFrame(tick); } }

    addEventListener('scroll', wake, { passive: true });
    new ResizeObserver(() => { measure(); wake(); }).observe(canvas);
    upright.addEventListener('change', () => { if (near) open(); });
    new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) { measure(); open(); wake(); } }, { rootMargin: '150% 0px' }).observe(section);
  });
})();
