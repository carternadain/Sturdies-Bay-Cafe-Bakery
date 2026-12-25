/* The ferry crossing: a flight over the real islands that moves as you scroll.

   images/ferry/ holds still views rendered in Blender from satellite and terrain data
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
  const DIR = 'images/ferry/', EVERY = 2;            // use every 2nd view; the rest are worked out
  const SIZE = 768, PAINT = [.8, .81, .8, .008, .016, .034, .02, .03, .04, .2, .23, .24, .33, .32, .3, .1, .07, .05, .75, .16, .03, .78, .79, .78, .012, .013, .015, .03, .03, .032, .13, .2, .18];   // the ferry's colours
  if (still) section.classList.add('is-still');

  let data = null, land = null, ship = null, set = null, name = '', keys = [], gl = null, G = null, ctx = null;
  let near = false, running = false, quality = 1, slow = 0, at = -1, last = 0, cw = 0, ch = 0, top = 0, floor = 0, edge = 12, dirty = true, caption = -1, was0 = 0;

  /* ---------- Drawing ---------- */
  const COMMON = `#version 300 es
    precision highp float; precision highp sampler2D;
    struct Cam { vec3 eye, right, up, fwd; vec2 f; };    // f: focal length in picture widths and heights
    uniform Cam now, A, B; uniform sampler2D picA, picB; uniform float mixB;
    vec3 project(Cam c, vec3 p) { vec3 v = p - c.eye; float d = dot(v, c.fwd); return vec3(.5 + c.f.x * dot(v, c.right) / d, .5 - c.f.y * dot(v, c.up) / d, d); }
    float inside(vec3 q) { vec2 e = min(q.xy, 1. - q.xy); return q.z > 0. ? smoothstep(-.002, .07, min(e.x, e.y)) : 0.; }
    vec4 shade(vec3 p, float wa, float wb) {
      vec3 a = project(A, p), b = project(B, p); wa *= inside(a) + 1e-4; wb *= inside(b) + 1e-4;
      return vec4((texture(picA, a.xy).rgb * wa + texture(picB, b.xy).rgb * wb) / (wa + wb), 1); }`;
  const PLACE = `
    uniform vec2 crop; uniform vec4 box;                 // box: the part of the screen being drawn, centre and half size
    vec4 place(vec3 p) { vec3 q = p - now.eye; float d = dot(q, now.fwd); vec2 s = 2. * now.f * vec2(dot(q, now.right), dot(q, now.up)) / crop; return vec4((s - box.xy * d) / box.zw, d - 20., d); }`;
  // the light of the pictures: low sun, blue sky, some haze, then the same film curve and grading
  const LIGHT = `
    const vec3 SUN = vec3(-.8365, -.4830, .2588), SUNLIT = vec3(1., .70, .41) * 3.18, SKY = vec3(.24, .31, .42);
    vec3 film(vec3 c, vec3 p) {
      vec3 v = p - now.eye; float l = length(v), hd = 36000. * (1. + max(0., now.eye.z - 350.) / 900.);
      c = mix(c, vec3(.52, .60, .72), 1. - exp(-l / hd)) * 1.23;
      c = mat3(.842479, .0423282, .0423757, .0784336, .8784686, .0784336, .0792237, .0791661, .8791430) * c;
      c = clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0., 1.);
      vec3 x = c * c, y = x * x; c = 15.5 * y * x - 40.14 * y * c + 31.96 * y - 6.868 * x * c + .4298 * x + .1191 * c - .00232;
      c = mat3(1.196879, -.0528969, -.0529716, -.0980209, 1.1519031, -.0980434, -.0990297, -.0989612, 1.1510737) * c;
      c = pow(max(c, 0.), vec3(1.18)) * 1.2; c = min(c, 1.); c += (c * c * (3. - 2. * c) - c) * .6; float g = dot(c, vec3(.3333)); c = g + (c - g) * 1.16;
      return clamp(c * (1. + vec3(.07, .015, -.07) * clamp(g * 1.6, 0., 1.)), 0., 1.); }`;
  const FAR_V = `#version 300 es
    in vec2 p; out vec2 v; void main() { v = p; gl_Position = vec4(p, .9999, 1); }`;
  const FAR_F = COMMON + `
    in vec2 v; uniform vec2 crop; out vec4 o;
    void main() {
      vec3 dir = now.fwd + now.right * (v.x * crop.x * .5 / now.f.x) + now.up * (v.y * crop.y * .5 / now.f.y);
      o = shade(dir.z > -2e-3 ? dir * 1e7 : now.eye - dir * (now.eye.z / dir.z), 1. - mixB, mixB);
    }`;
  /* The wake, a ribbon laid along the ferry's course: churned water off the stern that breaks up into streaks, a pale smooth
     track, foam at the bow, and the V of waves every ship makes. The foam stays where it is in the water as the ferry moves on. */
  const WAKE_V = COMMON + PLACE + LIGHT + `
    in vec4 p; in vec2 q; uniform float bow; out vec3 v, white, pale; out vec2 w; out float low;
    void main() { float x = max(0., bow - q.x), s; low = 1. - smoothstep(.3, .62, now.eye.z / length(now.eye - vec3(p.xy, 0)));      // the V of waves shows best from low down
      s = q.y * mix(22. + min(x, 100.) * .2, min(22. + x * .46, 230.), low > 0. ? 1. - smoothstep(460., 560., x) : 0.); w = p.xy + p.zw * s; v = vec3(s, bow - q.x, 0); vec3 a = vec3(w, 0); gl_Position = place(a);
      white = film(vec3(.66, .72, .73) * 1.3 * (SUNLIT * SUN.z + SKY), a); pale = film(vec3(.10, .24, .28) * (SUNLIT * SUN.z + SKY), a); }`;
  const WAKE_F = COMMON + `
    in vec3 v, white, pale; in vec2 w; in float low; uniform sampler2D noise; uniform float amp; out vec4 o;
    float n(float size) { return texture(noise, w / size).r; }
    void main() {
      float x = v.y, y = abs(v.x), st = x - 100., s0 = max(st, 0.); if (x < 0. || x > 1250.) discard;
      float ang = y / (x + 20.); if (y > 14. + s0 * .06 && (ang < .12 || ang > .43)) discard;      // open water: nothing to draw
      float half_ = 7.5 + pow(s0, .62) * .42, edge = (y + (n(364.) - .5) * (4. + s0 * .05)) / half_;
      float inn = (1. - smoothstep(.25, 1.25, edge)) * smoothstep(-4., 6., st), fine = texture(noise, mat2(.8, .6, -.6, .8) * w / 50.).g, lace = n(146.);
      float f1 = clamp((inn * exp(-s0 / 185.) * 1.05 + fine * .6 + lace * .6 - 1.02) * 2.4, 0., 1.);
      float rim = smoothstep(.55, .85, edge) * (1. - smoothstep(.9, 1.15, edge)) * smoothstep(0., 20., st) * exp(-s0 / 260.);
      float f2 = clamp((rim * .42 + lace - .8) * 2.4, 0., 1.);
      float bowl = (1. - smoothstep(.4, 3.4, abs(y - x * .3 - 5.5))) * exp(-x / 42.) * smoothstep(-1., 6., x), f3 = clamp((bowl + fine * .8 - .86) * 2.6, 0., 1.);
      float foam = clamp(max(max(f1, f2), f3) * amp, 0., 1.), slick = inn * exp(-s0 / 420.) * amp * .85 * smoothstep(.25, .6, n(400.));
      float env = smoothstep(.12, .30, ang) * (1. - smoothstep(.30, .43, ang)) * smoothstep(20., 130., x) * (1. - smoothstep(160., 480., x)) * smoothstep(.30, .62, n(667.)) * amp;
      float wave = sin((y * .578 - x * .816) * 6.2832 / 34.) * env, fade = 1. - smoothstep(1000., 1250., x);
      vec3 p = vec3(w, 0);
      vec4 c = vec4(wave > 0. ? pale * 1.15 : vec3(.03, .08, .13), 1) * abs(wave) * low * .32;
      c = mix(c, vec4(pale, 1), slick * .30); c = mix(c, vec4(white, 1), foam * .92); vec3 sea = shade(p, 1. - mixB, mixB).rgb;
      o = c * fade * smoothstep(-.03, .02, sea.b - max(sea.r, sea.g));      // only on blue: trees, rocks and dock in the picture stay in front
    }`;
  // where a point falls on the picture the sun sees, for the shadows the ferry casts on itself
  const SHADE = `
    vec3 fromSun(vec3 d) { return vec3(dot(d, vec3(-.5, .8660, 0)) / 62., dot(d, vec3(.2165, .1250, .9660)) / 40., -dot(d, vec3(-.8365, -.4830, .2588)) / 72.); }`;
  const SHIP_V = COMMON + PLACE + SHADE + `
    in vec3 p; in vec4 q; in vec2 k; uniform vec3 boat; uniform float mirror; out vec3 v, m, h; out vec2 e;
    void main() {
      float c = cos(boat.z), s = sin(boat.z); mat2 r = mat2(c, s, -s, c); vec3 a = p * .01; a.z *= mirror;
      v = vec3(r * a.xy + boat.xy, a.z); m = vec3(r * q.xy, q.z); e = k; h = fromSun(vec3(v.xy - boat.xy, p.z * .01 - 8.) + m * .25) * .5 + .5;
      gl_Position = mirror == 0. ? vec4(fromSun(vec3(r * p.xy * .01, p.z * .01 - 8.)), 1) : place(v); m.z *= mirror; }`;
  const SHIP_F = COMMON + LIGHT + `
    in vec3 v, m, h; in vec2 e; uniform float mirror; uniform vec3 paint[11]; uniform highp sampler2DShadow sunny; out vec4 o;
    void main() {
      if (mirror == 0.) { o = vec4(1); return; }
      if (v.z * mirror < 0.) discard;
      vec3 n = normalize(m), to = normalize(now.eye - v), base = paint[int(e.y * 255. + .5)]; float open = e.x;
      vec3 around = mix(vec3(.15, .23, .31), vec3(.26, .40, .58), .5 + .5 * n.z) * (.1 + .9 * open);
      vec3 c = base * (SUNLIT * 1.6 * max(dot(n, SUN), 0.) * texture(sunny, vec3(h.xy, h.z - .006)) + around);
      c += SKY * (.015 + .4 * pow(1. - max(dot(n, to), 0.), 5.)) * open;
      o = vec4(film(c, v), 1); if (mirror < 0.) o = vec4(o.rgb * vec3(.34, .36, .38), 1) * exp(v.z / 12.);
    }`;
  const PATCH_V = `#version 300 es
    in vec2 p; uniform float depth; out vec2 v; void main() { v = p * .5 + .5; gl_Position = vec4(p, depth, 1); }`;
  const PATCH_F = `#version 300 es
    precision highp float; in vec2 v; uniform sampler2D pic, noise; uniform vec2 ripple; uniform float strength, part; out vec4 o;
    void main() { vec2 u = v; if (ripple.x > 0.) u += (texture(noise, vec2(v.x * 1.3, v.y * 5.) + ripple.y).rg - .5) * ripple.x; o = texture(pic, clamp(u, 0., 1.) * part) * strength; }`;
  const LAND_V = COMMON + PLACE + `
    in vec3 p; out vec3 v; void main() { v = p; gl_Position = place(p); }`;
  const LAND_F = COMMON + `
    in vec3 v; out vec4 o; void main() { o = shade(v, 1. - mixB, mixB); }`;

  function build() {
    const program = (v, f, names = ['p']) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
      names.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'shader');
      const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
      return { p, u };
    };
    const mesh = (verts, parts, index) => {        // parts: [numbers, type, normalised, bytes per point, offset]
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      parts.forEach((a, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, ...a); });
      if (index) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
      gl.bindVertexArray(null); return { vao, n: index ? index.length : 3, type: index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT };
    };
    const t = data.terrain, verts = new Float32Array(t.nx * t.ny * 3), index = [];
    for (let j = 0, k = 0; j < t.ny; j++) for (let i = 0; i < t.nx; i++) { verts[k++] = t.x + i * t.step; verts[k++] = t.y - j * t.step; verts[k++] = land[j * t.nx + i] * t.unit; }
    for (let j = 0; j < t.ny - 1; j++) for (let i = 0; i < t.nx - 1; i++) { const a = j * t.nx + i, b = a + 1, c = a + t.nx, d = c + 1; if (land[a] || land[b] || land[c] || land[d]) index.push(a, c, b, b, c, d); }
    // the ferry's course, every 2nd point (20 m), with the direction square to it
    const c = data.course.points, count = Math.ceil(c.length / 4), W = 5, wake = new Float32Array(count * W * 6), strip = [];
    for (let i = 0, k = 0; i < count; i++) {
      const at = Math.min(i * 4, c.length - 2), g = Math.max(0, at - 2), h = Math.min(c.length - 2, at + 2), dx = c[h] - c[g], dy = c[h + 1] - c[g + 1], l = Math.hypot(dx, dy);
      for (let j = 0; j < W; j++, k += 6) wake.set([c[at], c[at + 1], -dy / l, dx / l, data.course.start + at / 2 * data.course.step, j / (W - 1) * 2 - 1], k);
      if (i) for (let j = 1; j < W; j++) { const d = i * W + j; strip.push(d - W - 1, d - 1, d - W, d - W, d - 1, d); }
    }
    const [points, corners] = new Uint32Array(ship, 0, 2), F = gl.FLOAT;
    G = {
      far: program(FAR_V, FAR_F), land: program(LAND_V, LAND_F), wake: program(WAKE_V, WAKE_F, ['p', 'q']), ship: program(SHIP_V, SHIP_F, ['p', 'q', 'k']), patch: program(PATCH_V, PATCH_F),
      quad: mesh(new Float32Array([-1, -1, 3, -1, -1, 3]), [[2, F, false, 0, 0]]), hills: mesh(verts, [[3, F, false, 0, 0]], new Uint32Array(index)),
      ribbon: mesh(wake, [[4, F, false, 24, 0], [2, F, false, 24, 16]], new Uint16Array(strip)), row: (W - 1) * 6,
      ferry: mesh(new Uint8Array(ship, 8, points * 12), [[3, gl.SHORT, false, 12, 0], [3, gl.BYTE, true, 12, 6], [2, gl.UNSIGNED_BYTE, true, 12, 9]], new Uint16Array(ship.slice(8 + points * 12), 0, corners)),
      noise: grain(), sprites: [sprite(), sprite()], shadow: shadow(),
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  }

  // soft random texture for the foam, repeating at its edges
  function grain() {
    const N = 128, out = new Float32Array(N * N * 2), px = new Uint8Array(N * N * 2); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let ch = 0; ch < 2; ch++) for (let cells = 8, gain = 1; cells <= 64; cells *= 2, gain *= .7) {
      const g = Float32Array.from({ length: cells * cells }, rnd), ease = Array.from({ length: N }, (_, i) => { const u = i * cells / N, a = Math.floor(u), t = u - a; return [a, (a + 1) % cells, t * t * (3 - 2 * t)]; });
      for (let y = 0; y < N; y++) { const [r, r1, v] = ease[y], a = r * cells, b = r1 * cells; for (let x = 0; x < N; x++) { const [i, j, u] = ease[x], p = g[a + i] + (g[a + j] - g[a + i]) * u; out[(y * N + x) * 2 + ch] += gain * (p + (g[b + i] + (g[b + j] - g[b + i]) * u - p) * v - .5); } }
    }
    for (let i = 0; i < px.length; i++) px[i] = Math.max(0, Math.min(255, 127.5 + out[i] * 255 * .30));
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  }
  // a small surface with smooth edges to draw the ferry on
  function sprite() {
    const tex = gl.createTexture(), fine = gl.createFramebuffer(), flat = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SIZE, SIZE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    for (const e of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + e], gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fine);
    for (const [at, kind] of [[gl.COLOR_ATTACHMENT0, gl.RGBA8], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]]) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, kind, SIZE, SIZE); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, flat); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fine, flat };
  }

  function shadow() {
    const tex = gl.createTexture(), fine = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 512, 512);
    for (const [k, v] of [['MIN_FILTER', gl.LINEAR], ['MAG_FILTER', gl.LINEAR], ['WRAP_S', gl.CLAMP_TO_EDGE], ['WRAP_T', gl.CLAMP_TO_EDGE], ['COMPARE_MODE', gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fine); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fine, at: NaN };
  }

  /* A view between frames, f in frames: [eye, look, focal, ferry x, y, heading, distance along its course, strength of the wake] */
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
      const W = canvas.width, H = canvas.height, full = [0, 0, 1, 1], ca = camera(set.frames[a.i]), cb = camera(set.frames[b.i]);
      const put = (u, key, c) => { for (const n of ['eye', 'right', 'up', 'fwd']) if (u[key + '.' + n]) gl.uniform3fv(u[key + '.' + n], c[n]); if (u[key + '.f']) gl.uniform2fv(u[key + '.f'], c.f); };
      const use = ({ p, u }, box) => { gl.useProgram(p); put(u, 'now', now); if (u['A.eye']) { put(u, 'A', ca); put(u, 'B', cb); gl.uniform1i(u.picA, 0); gl.uniform1i(u.picB, 1); gl.uniform1f(u.mixB, mix); } if (u.noise) gl.uniform1i(u.noise, 2); if (u.crop) gl.uniform2fv(u.crop, crop); if (u.box) gl.uniform4fv(u.box, box); return u; };
      const draw = (m, from = 0, n = m.n) => { gl.bindVertexArray(m.vao); if (m === G.quad) gl.drawArrays(gl.TRIANGLES, 0, 3); else gl.drawElements(gl.TRIANGLES, n, m.type, from); };
      const bind = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };
      // the ferry first, on its own small surface: upside down for its reflection, then upright
      const c = data.course, bow = v[10] + 52, t = Math.min(c.points.length / 2 - 2, Math.max(0, (v[10] - c.start) / c.step)), i = Math.floor(t) * 2, k = t - i / 2, boat = [c.points[i] + (c.points[i + 2] - c.points[i]) * k, c.points[i + 1] + (c.points[i + 3] - c.points[i + 1]) * k, v[9]];
      const q = [boat[0] - now.eye[0], boat[1] - now.eye[1], 8 - now.eye[2]], dot = e => q[0] * e[0] + q[1] * e[1] + q[2] * e[2], d = dot(now.fwd), r = Math.ceil(now.f[0] * 62 / d / crop[0] * W) + 2;
      const x = Math.round((.5 + now.f[0] * dot(now.right) / d / crop[0]) * W) - r, y = Math.round((.5 + now.f[1] * dot(now.up) / d / crop[1]) * H) - r, seen = d > 0 && x < W && y < H && x > -2 * r && y > -2 * r;
      gl.enable(gl.SCISSOR_TEST);
      if (seen && !(Math.abs(G.shadow.at - v[9]) < .02)) {    // the shadows only move when the ferry turns
        G.shadow.at = v[9]; gl.scissor(0, 0, 512, 512); const u = use(G.ship, full); bind(3, null); gl.bindFramebuffer(gl.FRAMEBUFFER, G.shadow.fine); gl.viewport(0, 0, 512, 512); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform3fv(u.boat, boat); gl.uniform1f(u.mirror, 0); gl.uniform1i(u.sunny, 3); draw(G.ferry); bind(3, G.shadow.tex);
      }
      const some = seen ? [[0, -1, 1.2], [1, 1, 2.6]].slice(r < 24 || quality < .6 ? 1 : 0) : [];      // no reflection when far off, or on a slow device
      for (const [n, up, sharp] of some) {
        const s = G.sprites[n], u = use(G.ship, [2 * (x + r) / W - 1, 2 * (y + r) / H - 1, 2 * r / W, 2 * r / H]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, s.fine); const side = s.side = Math.min(SIZE, Math.ceil(r * sharp)); gl.viewport(0, 0, side, side); gl.scissor(0, 0, side, side); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform3fv(u.boat, boat); gl.uniform1f(u.mirror, up); gl.uniform3fv(u.paint, PAINT); draw(G.ferry);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.fine); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.flat); gl.blitFramebuffer(0, 0, side, side, 0, 0, side, side, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT);
      bind(0, a.tex); bind(1, b.tex); bind(2, G.noise);
      use(G.land, full); draw(G.hills); use(G.far, full); draw(G.quad);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      let u = use(G.wake, full); gl.uniform1f(u.bow, bow); gl.uniform1f(u.amp, v[11]);
      const head = Math.min(Math.ceil(c.points.length / 4) - 1, Math.ceil((bow - c.start) / c.step / 2)), tail = Math.max(0, head - 64); gl.disable(gl.DEPTH_TEST); draw(G.ribbon, tail * G.row * 2, (head - tail) * G.row); gl.enable(gl.DEPTH_TEST);
      for (const [n] of some) {
        const side = G.sprites[n].side; u = use(G.patch); bind(0, G.sprites[n].tex); gl.uniform1i(u.pic, 0); gl.uniform1f(u.depth, 1 - 20 / Math.max(21, d - 60)); gl.uniform1f(u.part, side / SIZE); gl.uniform2f(u.ripple, n ? 0 : .03, v[10] / 90); gl.uniform1f(u.strength, n ? 1 : .8);
        gl.viewport(x, y, 2 * r, 2 * r); draw(G.quad);
      }
      gl.disable(gl.BLEND); gl.depthMask(true);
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
  const picture = async i => createImageBitmap(await (await fetch(`${DIR}${name}${gl ? '-sea' : ''}/${String(i).padStart(3, '0')}.webp`)).blob());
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
    const s = quality * Math.min(devicePixelRatio || 1, 1.05 * Math.max(set.w / cw, set.h / ch), 2), W = Math.round(cw * s), H = Math.round(ch * s);   // no sharper than the pictures are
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
    const get = (n, as) => fetch(DIR + n).then(r => r[as]());
    const [flight, bin, model] = await Promise.all([get('flight.json', 'json'), get('terrain.bin', 'arrayBuffer'), get('ferry.bin', 'arrayBuffer')]);
    data = flight; land = new Uint8Array(bin); ship = model;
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
