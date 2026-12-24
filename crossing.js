/* The ferry crossing: a flight over the real islands that moves as you scroll.

   images/crossing/ holds still views rendered in Blender from satellite and terrain data
   (wide/ for computers and tablets, tall/ for phones held upright). flight.json says where the
   camera and the ferry were in each one, and terrain.bin is the height of the land.
   With those, the graphics chip lays the two nearest views over the land and looks at them from
   any point in between, so the motion is continuous without needing hundreds of pictures. */
(() => {
  const section = document.getElementById('crossing');
  if (!section) return;
  const stage = section.querySelector('.crossing-stage'), canvas = section.querySelector('canvas'), text = section.querySelector('.crossing-text');
  const steps = [...section.querySelectorAll('.crossing-text li')], marks = [...section.querySelectorAll('.mark')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DIR = 'images/crossing/', EVERY = 2;            // use every 2nd view; the rest are worked out
  if (still) section.classList.add('is-still');

  let data = null, land = null, set = null, name = '', keys = [], gl = null, G = null, ctx = null;
  let near = false, running = false, quality = 1, slow = 0, at = -1, last = 0, cw = 0, ch = 0, top = 0, floor = 0, edge = 12, dirty = true, caption = -1, was0 = 0;

  /* ---------- Drawing ---------- */
  const COMMON = `#version 300 es
    precision highp float; precision highp sampler2D;
    struct Cam { vec3 eye, right, up, fwd; vec2 f; };    // f: focal length in picture widths and heights
    uniform Cam now, A, B; uniform sampler2D picA, picB; uniform float mixB; uniform vec3 boat, boatA, boatB;
    vec3 project(Cam c, vec3 p) { vec3 v = p - c.eye; float d = dot(v, c.fwd); return vec3(.5 + c.f.x * dot(v, c.right) / d, .5 - c.f.y * dot(v, c.up) / d, d); }
    float inside(vec3 q) { vec2 e = min(q.xy, 1. - q.xy); return q.z > 0. ? smoothstep(-.002, .01, min(e.x, e.y)) : 0.; }
    vec4 shade(vec3 pa, vec3 pb, float wa, float wb) {
      vec3 a = project(A, pa), b = project(B, pb); wa *= inside(a) + 1e-4; wb *= inside(b) + 1e-4;
      return vec4((texture(picA, a.xy).rgb * wa + texture(picB, b.xy).rgb * wb) / (wa + wb), 1); }`;
  const FAR_V = `#version 300 es
    in vec2 p; out vec2 v; void main() { v = p; gl_Position = vec4(p, .9999, 1); }`;
  const FAR_F = COMMON + `
    in vec2 v; uniform vec2 crop; out vec4 o;
    vec3 carry(vec3 p, vec3 from, vec3 to) { float a = to.z - from.z, c = cos(a), s = sin(a); vec2 d = p.xy - from.xy; return vec3(to.xy + vec2(c * d.x - s * d.y, s * d.x + c * d.y), p.z); }
    float hull(vec2 p, vec3 at) {                        // 0 at the ferry, 1 around its edge; set back a little because it stands tall
      vec2 d = p - at.xy - normalize(at.xy - now.eye.xy) * 22.; float c = cos(at.z), s = sin(at.z); return length(vec2(c * d.x + s * d.y, c * d.y - s * d.x) / vec2(112., 66.)); }
    void main() {
      vec3 dir = now.fwd + now.right * (v.x * crop.x * .5 / now.f.x) + now.up * (v.y * crop.y * .5 / now.f.y);
      if (dir.z > -2e-3) { vec3 q = dir * 1e7; o = shade(q, q, 1. - mixB, mixB); return; }
      vec3 p = now.eye - dir * (now.eye.z / dir.z);
      // the ferry moves over the water, so its patch of sea is carried along with it
      float here = 1. - smoothstep(.72, 1., hull(p.xy, boat)), oldA = 1. - smoothstep(.95, 1.1, hull(p.xy, boatA)), oldB = 1. - smoothstep(.95, 1.1, hull(p.xy, boatB));
      vec4 sea = shade(p, p, (1. - mixB) * (1. - oldA) + 1e-3, mixB * (1. - oldB) + 1e-3);
      o = here > 0. ? mix(sea, shade(carry(p, boat, boatA), carry(p, boat, boatB), 1. - mixB, mixB), here) : sea;
    }`;
  const LAND_V = COMMON + `
    in vec3 p; uniform vec2 crop; out vec3 v;
    void main() { v = p; vec3 q = p - now.eye; float d = dot(q, now.fwd); gl_Position = vec4(2. * now.f.x * dot(q, now.right) / crop.x, 2. * now.f.y * dot(q, now.up) / crop.y, d - 20., d); }`;
  const LAND_F = COMMON + `
    in vec3 v; out vec4 o; void main() { o = shade(v, v, 1. - mixB, mixB); }`;

  function build() {
    const program = (v, f) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
      const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
      return { p, u };
    };
    const mesh = (verts, size, index) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
      if (index) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
      return { vao, n: index ? index.length : 3 };
    };
    const t = data.terrain, verts = new Float32Array(t.nx * t.ny * 3), index = [];
    for (let j = 0, k = 0; j < t.ny; j++) for (let i = 0; i < t.nx; i++) { verts[k++] = t.x + i * t.step; verts[k++] = t.y - j * t.step; verts[k++] = land[j * t.nx + i] * t.unit; }
    for (let j = 0; j < t.ny - 1; j++) for (let i = 0; i < t.nx - 1; i++) { const a = j * t.nx + i, b = a + 1, c = a + t.nx, d = c + 1; if (land[a] || land[b] || land[c] || land[d]) index.push(a, c, b, b, c, d); }
    G = { far: program(FAR_V, FAR_F), land: program(LAND_V, LAND_F), quad: mesh(new Float32Array([-1, -1, 3, -1, -1, 3]), 2), hills: mesh(verts, 3, new Uint32Array(index)) };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  }

  /* A view between frames, f in frames: [eye, look, focal, ferry x, y, heading] */
  const view = f => { const F = set.frames, i = Math.min(F.length - 2, Math.floor(f)), k = f - i; return F[i].map((x, n) => x + (F[i + 1][n] - x) * k); };
  function camera(v) {
    let x = v[3] - v[0], y = v[4] - v[1], z = v[5] - v[2]; const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    const m = Math.hypot(x, y), right = [y / m, -x / m, 0];
    return { eye: v.slice(0, 3), fwd: [x, y, z], right, up: [right[1] * z, -right[0] * z, right[0] * y - right[1] * x], f: [v[6] / set.w, v[6] / set.h] };
  }
  const cover = () => { const s = Math.max(cw / set.w, ch / set.h); return [cw / (set.w * s), ch / (set.h * s)]; };

  function paint(f) {
    let a = null, b = null;
    for (const k of keys) { if (!k.ready) continue; if (k.i <= f) a = k; else { b = k; break; } }
    if (!a && !b) return false;
    a = a || b; b = b || a;
    const mix = a === b ? 0 : (f - a.i) / (b.i - a.i), v = view(f), now = camera(v), crop = cover();
    if (gl) {
      const boat = i => set.frames[i].slice(7), put = (u, key, c) => { for (const n of ['eye', 'right', 'up', 'fwd']) if (u[key + '.' + n]) gl.uniform3fv(u[key + '.' + n], c[n]); if (u[key + '.f']) gl.uniform2fv(u[key + '.f'], c.f); };
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.tex);
      const ca = camera(set.frames[a.i]), cb = camera(set.frames[b.i]);
      for (const [{ p, u }, m] of [[G.land, G.hills], [G.far, G.quad]]) {
        gl.useProgram(p); put(u, 'now', now); put(u, 'A', ca); put(u, 'B', cb);
        gl.uniform1i(u.picA, 0); gl.uniform1i(u.picB, 1); gl.uniform1f(u.mixB, mix); gl.uniform2fv(u.crop, crop);
        if (u.boat) { gl.uniform3fv(u.boat, v.slice(7)); gl.uniform3fv(u.boatA, boat(a.i)); gl.uniform3fv(u.boatB, boat(b.i)); }
        gl.bindVertexArray(m.vao);
        if (m === G.hills) gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); else gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    } else {                                              // no WebGL: just the nearest picture
      const pic = (mix < .5 ? a : b).pic, w = canvas.width / crop[0], h = canvas.height / crop[1];
      ctx.drawImage(pic, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    }
    for (const m of marks) {
      const P = data.places[m.dataset.at], q = [P[0] - now.eye[0], P[1] - now.eye[1], P[2] - now.eye[2]], dot = c => q[0] * c[0] + q[1] * c[1] + q[2] * c[2], d = dot(now.fwd);
      const x = (.5 + now.f[0] * dot(now.right) / d / crop[0]) * cw, y = (.5 - now.f[1] * dot(now.up) / d / crop[1]) * ch, s = f / (set.frames.length - 1);
      const on = d > 0 && s >= m.from && s <= m.to && x > edge && x + m.w < cw - 8 && y - m.h > floor && y < ch - 12;
      if (on) m.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      if (on !== m.on) m.classList.toggle('on', m.on = on);
    }
    return true;
  }

  /* ---------- Loading: a few views across the whole flight first, then the gaps ---------- */
  const post = [];                                        // pictures waiting to go to the graphics chip, one per screen refresh
  function upload() {
    const k = post.shift(); if (!k || !keys.includes(k)) return;
    if (gl) {
      k.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, k.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, k.pic);
      for (const e of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + e], gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      k.pic.close?.(); k.pic = null;
    }
    k.ready = dirty = true;
  }
  // before the flight is on screen, hand them over a little at a time so the scene before it stays smooth
  let drops = 0;
  function drip() { if (drops || near || !post.length) return; drops = setTimeout(() => { drops = 0; if (!near && gl && !gl.isContextLost()) { upload(); drip(); } }, 80); }
  const picture = async i => createImageBitmap(await (await fetch(`${DIR}${name}/${String(i).padStart(3, '0')}.webp`)).blob());
  function load() {
    const want = cw / ch < .85 ? 'tall' : 'wide';
    if (want === name) return;
    if (gl) for (const k of keys) if (k.tex) gl.deleteTexture(k.tex);
    name = want; set = data[name]; post.length = 0; at = -1;
    const end = set.frames.length - 1, mine = keys = []; for (let i = 0; i < end; i += EVERY) mine.push({ i }); mine.push({ i: end });
    const queue = new Set(), n = mine.length - 1;
    if (still) queue.add(mine[n]);
    else { queue.add(mine[Math.round(progress() * n)]); for (const s of navigator.connection?.saveData ? [8, 4] : [8, 4, 2, 1]) for (let i = 0; i <= n; i += s) queue.add(mine[i]); queue.add(mine[n]); }
    const list = [...queue];
    const worker = async () => { while (list.length && mine === keys) { const k = list.shift(); try { k.pic = await picture(k.i); if (mine === keys) { post.push(k); start(); drip(); } } catch { /* skipped: its neighbours cover for it */ } } };
    for (let i = 0; i < 6; i++) worker();
  }

  /* ---------- Scrolling ---------- */
  function measure() {
    cw = canvas.clientWidth; ch = canvas.clientHeight; top = parseFloat(getComputedStyle(stage).top) || 0;
    edge = 12 + (parseFloat(getComputedStyle(section).getPropertyValue('--rail')) || 0);
    floor = text.offsetTop + text.offsetHeight + 6;
    for (const m of marks) { m.w = m.offsetWidth; m.h = m.offsetHeight; [m.from, m.to] = m.dataset.show.split(',').map(Number); }
    if (!set) return;
    const s = quality * Math.min(devicePixelRatio || 1, 1.25 * Math.max(set.w / cw, set.h / ch), 2), W = Math.round(cw * s), H = Math.round(ch * s);   // no sharper than the pictures are
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    dirty = true;
  }
  const progress = () => still ? 1 : Math.min(1, Math.max(0, (top - section.getBoundingClientRect().top) / (section.offsetHeight - stage.offsetHeight)));

  function tick(time) {
    if (!near || !set) { running = false; return; }
    const dt = Math.min(.05, Math.max(.001, (time - last) / 1000)), end = set.frames.length - 1, goal = progress() * end, was = at; last = time;
    upload();
    // struggling for a while: draw fewer pixels
    slow = time - was0 > 24 ? slow + 1 : Math.max(0, slow - 2); was0 = time;
    if (slow > 14 && quality > .5) { quality = Math.max(.5, quality * .75); slow = 0; measure(); }
    at = at < 0 || still ? goal : at + (goal - at) * (1 - Math.exp(-dt * 16));
    if (Math.abs(goal - at) < .003) at = goal;
    if (at !== was || dirty) { dirty = false; if (paint(at)) canvas.classList.add('ready'); }
    const c = at / end < .34 ? 0 : at / end < .84 ? 1 : 2;
    if (c !== caption) { caption = c; steps.forEach((li, i) => li.classList.toggle('on', i === c)); }
    if (at === goal && !post.length && !dirty) { running = false; return; }
    requestAnimationFrame(tick);
  }
  function start() { if (near && set && !running) { running = true; last = was0 = performance.now(); slow = 0; requestAnimationFrame(tick); } }

  async function open() {
    const [flight, bin] = await Promise.all([fetch(DIR + 'flight.json').then(r => r.json()), fetch(DIR + 'terrain.bin').then(r => r.arrayBuffer())]);
    data = flight; land = new Uint8Array(bin);
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (gl) build(); else ctx = canvas.getContext('2d');
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { build(); name = ''; load(); measure(); start(); });
    measure(); load(); measure(); start();
  }
  new IntersectionObserver((e, me) => { if (e[0].isIntersecting) { me.disconnect(); open().catch(err => console.error(err)); } }, { rootMargin: '550% 0px' }).observe(section);
  new IntersectionObserver(e => { near = e[0].isIntersecting; start(); }).observe(stage);
  addEventListener('scroll', start, { passive: true });
  addEventListener('resize', () => { if (data) { measure(); load(); measure(); start(); } });
})();
