/* The crossing: the chart from the top of the page, lifted into 3D.
   It starts flat, in the header's own colours, lines and lettering. The islands swell
   up out of the paper with the light raking across them, and the camera follows the
   coffee up the road and over on the ferry, always from high above.
   Plain WebGL2, no libraries. Everything is generated here: no image files.

   Units: map units, x = east, z = south, y = up. The ferry is about 48 long. */
(function () {
  const section = document.getElementById('crossing');
  if (!section) return;
  const canvas = section.querySelector('canvas');
  const steps = [...section.querySelectorAll('li')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl2', { antialias: true, stencil: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { section.classList.add('no-3d'); return; }
  if (still) section.classList.add('is-still');

  /* ---------- Map ---------- */
  const TALL = .62;                // how much the hills are raised
  const X0 = -150, Z0 = -150, CELL = 2.5, NX = 481, NZ = 661;
  const LANDS = [ // [height, how fast it climbs inland, outline]
    [72, 95, [[-400,-400],[-120,-300],[-60,0],[20,300],[60,520],[110,680],[170,880],[225,1010],[255,900],[290,810],[350,775],[400,825],[410,960],[430,1100],[450,1230],[410,1330],[330,1370],[240,1340],[150,1420],[0,1470],[-400,1500]]],
    [98, 60, [[120,180],[220,260],[290,400],[330,520],[320,640],[250,690],[190,600],[150,480],[100,330]]],
    [56, 42, [[480,640],[540,620],[600,700],[660,790],[640,860],[570,830],[510,740]]],
    [66, 44, [[250,-140],[300,-150],[400,30],[500,180],[610,310],[655,362],[612,384],[560,350],[470,260],[360,110],[280,-20]]],
    [66, 38, [[600,462],[680,428],[770,450],[790,520],[720,570],[630,550],[590,505]]],
    [70, 45, [[730,640],[840,600],[960,640],[980,720],[860,740],[760,710]]],
    [24, 18, [[380,445],[412,420],[428,452],[398,482]]],
    [20, 14, [[455,735],[475,760],[462,790],[445,765]]]
  ];
  const bezier = (P, n) => {
    const out = [];
    for (let s = 0; s + 3 < P.length; s += 3) for (let i = s ? 1 : 0; i <= n; i++) {
      const t = i / n, u = 1 - t, [a, b, c, d] = P.slice(s, s + 4);
      out.push([0, 1].map(k => u*u*u*a[k] + 3*u*u*t*b[k] + 3*u*t*t*c[k] + t*t*t*d[k]));
    }
    return out;
  };
  // even spacing along a curve, so the ferry keeps a steady speed
  const even = (pts, n) => {
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
    let j = 1;
    return Array.from({ length: n + 1 }, (_, i) => {
      const d = L[L.length-1] * i / n;
      while (j < L.length - 1 && L[j] < d) j++;
      const f = (d - L[j-1]) / (L[j] - L[j-1] || 1);
      return [pts[j-1][0] + (pts[j][0]-pts[j-1][0]) * f, pts[j-1][1] + (pts[j][1]-pts[j-1][1]) * f];
    });
  };
  const ROAD = even(bezier([[395,1290],[425,1150],[350,980],[345,900],[343,860],[352,810],[368,786]], 40), 100);
  const LANE = even(bezier([[372,762],[400,700],[425,650],[430,590],[435,520],[455,440],[520,412],[562,394],[632,462],[648,418]], 40), 200);
  const BAKERY = [628, 366];
  const WALK = even(bezier([[652,392],[648,384],[640,378],[634,372]], 12), 16); // terminal to door
  const POD = even(bezier([[478,520],[486,470],[540,452],[556,500],[572,548],[552,612],[516,606],[484,600],[470,570],[478,520]], 40), 160);

  // Seeded value noise, same idea as the hero chart
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const R = Float32Array.from({ length: 4096 }, rand);
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const at = (i, j) => R[((i & 63) + (j & 63) * 64)];
    const a = at(xi, yi), b = at(xi+1, yi), c = at(xi, yi+1), d = at(xi+1, yi+1);
    return a + (b-a)*u + (c-a)*v + (a-b-c+d)*u*v;
  };
  const fbm = (x, y) => noise(x, y) * .55 + noise(x*2.1+7, y*2.1) * .28 + noise(x*4.3, y*4.3+3) * .17;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  function signedDistance(P, x, z) { // positive inside
    let best = 1e9, inside = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const ax = P[j][0], az = P[j][1], bx = P[i][0]-ax, bz = P[i][1]-az, px = x-ax, pz = z-az;
      const t = clamp((px*bx + pz*bz) / (bx*bx + bz*bz)), dx = px-bx*t, dz = pz-bz*t;
      best = Math.min(best, dx*dx + dz*dz);
      if ((P[i][1] > z) !== (az > z) && x < (ax - P[i][0]) * (z - P[i][1]) / (az - P[i][1]) + P[i][0]) inside = !inside;
    }
    return (inside ? 1 : -1) * Math.sqrt(best);
  }
  const nearest = (P, x, z, step) => {
    let b = 1e9;
    for (let i = 0; i < P.length; i += step) b = Math.min(b, (P[i][0]-x)**2 + (P[i][1]-z)**2);
    return Math.sqrt(b);
  };
  const boxes = LANDS.map(([,, P]) => [Math.min(...P.map(p=>p[0])), Math.max(...P.map(p=>p[0])), Math.min(...P.map(p=>p[1])), Math.max(...P.map(p=>p[1]))]);

  function heightAt(x, z) {
    const wobble = (fbm(x*.022, z*.022) - .5) * 34;
    let h = -1e9;
    for (let i = 0; i < LANDS.length; i++) {
      const [tall, slope, P] = LANDS[i], B = boxes[i];
      const away = Math.hypot(Math.max(B[0]-x, 0, x-B[1]), Math.max(B[2]-z, 0, z-B[3]));
      const d = (away > 90 ? -away : signedDistance(P, x, z)) + wobble * (tall < 30 ? .4 : 1);
      h = Math.max(h, d > 0 ? tall * (1 - Math.exp(-d / slope)) * (.35 + 1.15 * fbm(x*.013+20, z*.013)) : d * .42 + (fbm(x*.017+40, z*.017) - .5) * 26 * smooth(0, 70, -d) - 2 * smooth(0, 70, -d));
    }
    // gentle ground along the road, in town and around the bakery; open water in the ferry lane
    if (x > 325 && x < 440 && z > 790 && z < 1330 && h < 3.6 && (nearest(ROAD, x, z, 2) < 11 || Math.hypot(x-390, z-1275) < 36)) h = 3.6;
    if (x > 260 && x < 520 && z > 740 && h > 0) {
      const low = Math.min(nearest(ROAD, x, z, 4), Math.hypot(x-395, z-1275) - 24);
      h = Math.min(h, mix(4, 42, smooth(4, 170, low)));
    }
    const b = Math.hypot(x - BAKERY[0], z - BAKERY[1]);
    if (b < 95) { h = Math.min(h, mix(5, 60, smooth(20, 95, b))); if (b < 21) h = Math.max(h, 4); }
    if (x > 330 && x < 660 && z > 370 && z < 800) {
      const l = nearest(LANE, x, z, 4);
      if (l < 34) h = Math.min(h, mix(-14, 12, smooth(8, 34, l)));
    }
    return h;
  }

  /* ---------- Building the chart, in small slices so scrolling never stalls ---------- */
  const H = new Float32Array(NX * NZ);
  const sample = (x, z) => H[clamp(Math.round((z-Z0)/CELL), 0, NZ-1) * NX + clamp(Math.round((x-X0)/CELL), 0, NX-1)];
  let sliceStart = 0;
  const breathe = () => performance.now() - sliceStart > 9 ? new Promise(r => setTimeout(() => { sliceStart = performance.now(); r(); })) : null;
  async function blur(A, reach, times_) { // running average, both ways
    const B = new Float32Array(A.length), n = reach * 2 + 1;
    for (let t = 0; t < times_; t++) for (const [count, len, step, next] of [[NZ, NX, 1, NX], [NX, NZ, NX, 1]]) {
      for (let l = 0; l < count; l++) {
        let sum = 0; const at = i => A[l*next + clamp(i, 0, len-1)*step];
        for (let i = -reach; i <= reach; i++) sum += at(i);
        for (let i = 0; i < len; i++) { B[l*next + i*step] = sum / n; sum += at(i+reach+1) - at(i-reach); }
        if (l % 40 === 0) await breathe();
      }
      A.set(B);
    }
    return A;
  }
  async function buildField() {
    sliceStart = performance.now();
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) H[j*NX+i] = heightAt(X0 + i*CELL, Z0 + j*CELL);
      await breathe();
    }
    await blur(H, 2, 2);
    const wide = await blur(H.slice(), 7, 2), out = new Float32Array(NX * NZ * 4);
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j*NX + i, at = (a, b) => Math.max(0, H[clamp(b, 0, NZ-1)*NX + clamp(a, 0, NX-1)]);
        out[k*4] = H[k]; out[k*4+1] = (at(i+1,j) - at(i-1,j)) / (2*CELL); out[k*4+2] = (at(i,j+1) - at(i,j-1)) / (2*CELL); out[k*4+3] = Math.max(0, wide[k] - H[k]);
      }
      await breathe();
    }
    return out;
  }

  /* ---------- Solid shapes: x, y, z, normal, colour ---------- */
  const INK = [.07,.11,.133], PAPER = [.985,.985,.97], PINK = [.69,.125,.48], DECK = [.87,.89,.885], GLASS = [.42,.50,.54];
  function shape() {
    const v = [];
    const put = (p, n, c) => v.push(...p, ...n, ...c);
    const face = (pts, col) => {
      const [a, b, c] = pts, u = [0,1,2].map(i=>b[i]-a[i]), w = [0,1,2].map(i=>c[i]-a[i]);
      const n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]], l = Math.hypot(...n) || 1, m = n.map(q => q / l);
      for (let i = 1; i < pts.length-1; i++) for (const p of [pts[0], pts[i], pts[i+1]]) put(p, m, col);
    };
    // A rounded slab: smooth all the way round. pow > 2 squares it off, longer than wide points it
    const slab = (cx, cz, l, w, y0, y1, side, lid, pow = 2.6, flare = 1) => {
      const N = 56, at = i => { const a = i * 2 * Math.PI / N, c = Math.cos(a), s = Math.sin(a);
        const x = Math.sign(c) * Math.abs(c) ** (2/pow) * l, z = Math.sign(s) * Math.abs(s) ** (2/pow) * w;
        const nx = Math.sign(x) * Math.abs(x/l) ** (pow-1) / l, nz = Math.sign(z) * Math.abs(z/w) ** (pow-1) / w, k = Math.hypot(nx, nz) || 1;
        return [x, z, nx/k, nz/k]; };
      for (let i = 0; i < N; i++) {
        const a = at(i), b = at(i+1), q = (p, y, f) => [cx + p[0]*f, y, cz + p[1]*f], n = p => [p[2], .05, p[3]];
        for (const [p, y, f] of [[a,y0,1],[a,y1,flare],[b,y0,1],[b,y0,1],[a,y1,flare],[b,y1,flare]]) put(q(p, y, f), n(p), side);
        for (const p of [[cx,y1,cz], q(b, y1, flare), q(a, y1, flare)]) put(p, [0,1,0], lid || side);
      }
    };
    const lathe = (R, col) => { const N = 40; // [radius, height] profile spun round, smooth normals
      for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < N; j++) {
        const nrm = k => { const a = R[Math.max(0,k-1)], b = R[Math.min(R.length-1,k+1)], dx = b[1]-a[1], dy = a[0]-b[0], l = Math.hypot(dx, dy) || 1; return [dx/l, dy/l]; };
        const p = (k, m) => { const a = m*2*Math.PI/N, n = nrm(k); put([Math.cos(a)*R[k][0], R[k][1], Math.sin(a)*R[k][0]], [Math.cos(a)*n[0], n[1], Math.sin(a)*n[0]], col); };
        p(i,j); p(i+1,j); p(i,j+1); p(i,j+1); p(i+1,j); p(i+1,j+1);
      } };
    return { put, face, slab, lathe, data: () => new Float32Array(v) };
  }
  function ferryShape(shade) { // the ferry from the header, in the round. shade: just the outline, for its shadow
    const s = shape();
    if (shade) { s.slab(0, 0, 24.3, 6.3, 0, 3.9, INK, INK, 2.3); s.slab(0, 0, 20.5, 5.5, 0, 6.9, INK, INK, 3.4); s.slab(0, 0, 17, 4.9, 0, 9.4, INK, INK, 3.6); s.slab(0, 0, 3.1, 1.75, 0, 14.6, INK, INK, 2.4); return s.data(); }
    s.slab(0, 0, 23, 5.9, -1.5, 3.2, INK, INK, 2.3, 1.05);
    s.slab(0, 0, 24.3, 6.3, 3.2, 3.9, PINK, DECK, 2.3);
    s.slab(0, 0, 20.5, 5.5, 3.9, 6.9, PAPER, DECK, 3.4);
    s.slab(0, 0, 20.54, 5.56, 5.0, 5.9, GLASS, DECK, 3.4);
    s.slab(0, 0, 17, 4.9, 6.9, 9.4, PAPER, DECK, 3.6);
    s.slab(0, 0, 17.04, 4.96, 7.7, 8.5, GLASS, DECK, 3.6);
    for (const d of [-1, 1]) {
      s.slab(d*12, 0, 2.6, 4.3, 9.4, 11.6, PAPER, PINK, 4);
      s.slab(d*12, 0, 2.72, 4.42, 10.2, 11.1, INK, INK, 4);
      s.slab(d*12, 0, .22, .22, 11.6, 16, INK, INK, 2);
      for (const z of [-3.9, 3.9]) s.slab(d*5.2, z, 2.1, .62, 9.4, 10.3, PINK, PAPER, 2.2);
    }
    s.slab(0, 0, 3.1, 1.75, 9.4, 14.6, INK, INK, 2.4, .9);
    s.slab(0, 0, 3.02, 1.7, 11.3, 12.9, PINK, PINK, 2.4, .97);
    return s.data();
  }
  function orcaShape() {
    const s = shape();
    const R = [[-8,.12],[-7,.38],[-5.5,.8],[-3.5,1.4],[-1.2,1.95],[1.2,2.1],[3.4,1.85],[5,1.4],[6.2,.8],[6.8,.12]], N = 28, M = 36;
    const rad = x => { let i = 1; while (i < R.length-1 && R[i][0] < x) i++; const t = smooth(R[i-1][0], R[i][0], x); return mix(R[i-1][1], R[i][1], t); };
    const at = (i, j) => { const x = mix(-8, 6.8, i / M), k = rad(x), b = j * 2 * Math.PI / N, sl = (rad(x+.3) - rad(x-.3)) / .6; return [[x, Math.cos(b)*k*.92, Math.sin(b)*k], [-sl, Math.cos(b), Math.sin(b)]]; };
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
      const x = mix(-8, 6.8, (i+.5) / M), up = Math.cos((j+.5) * 2 * Math.PI / N);
      const eye = x > 3.3 && x < 5.2 && up > .30 && up < .72, saddle = x > -2.9 && x < -.8 && up > .45 && up < .97, white = eye || up < -.5;
      for (const [a, b] of [[i,j],[i+1,j],[i,j+1],[i,j+1],[i+1,j],[i+1,j+1]]) { const [p, n] = at(a, b); s.put(p, n, white ? PAPER : saddle ? [.50,.55,.57] : INK); }
    }
    for (const d of [-1, 1]) for (const f of [
      [[3,-.4,d*1.5],[1.5,-.5,d*1.6],[.2,-1,d*3.9],[1,-1,d*4.4],[2.6,-.7,d*3.2]],
      [[-7,.1,0],[-7.8,.2,d*1.5],[-9.4,.3,d*3.2],[-9,.2,d*1.2],[-8.6,.1,0]],
      [[1.4,1.6,d*.24],[.6,3.4,d*.14],[-.5,5.4,0],[-1.1,5.3,0],[-.9,3.2,d*.14],[-1.3,1.6,d*.24]]]) { s.face(f, INK); s.face(f.slice().reverse(), INK); }
    return s.data();
  }
  function lightShape() { // the bakery's magenta light, same outline as in the header
    const s = shape(), R = [];
    for (let i = 0; i <= 30; i++) { const t = i / 30; R.push([5.6 * Math.sin(Math.PI * t ** .62) ** .85 * (1 - t * .25) + .01, 5 + t * 27]); }
    s.lathe(R, PINK);
    s.lathe(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI; return [Math.sin(a) * 2.9 + .01, 2.9 - Math.cos(a) * 2.9]; }), PINK);
    return s.data();
  }

  /* ---------- Shaders ---------- */
  const COMMON = `#version 300 es
    precision highp float; precision highp sampler2D;
    uniform mat4 uVP; uniform vec2 uFocus, uFade; uniform vec3 uEye, uSun; uniform float uRise, uTime, uReveal, uPx;
    uniform sampler2D uMap; // height, slope x, slope z, how sunk the ground is
    const vec3 INK = vec3(.07,.11,.133), PAPER = vec3(.984,.984,.969), BUFF = vec3(.925,.875,.69), SHALLOW = vec3(.812,.894,.925), PINK = vec3(.69,.125,.48);
    const vec2 MIN = vec2(${X0},${Z0}), SIZE = vec2(${(NX-1)*CELL},${(NZ-1)*CELL}), TEX = vec2(${NX},${NZ}), START = vec2(395,1290);
    vec2 uvOf(vec2 p) { return ((p - MIN) / ${CELL} + .5) / TEX; }
    float swell(vec2 p) { return smoothstep(0., 1., uRise * 1.9 - distance(p, START) * .0007); } // rises from Victoria outwards
    float ground(vec2 p) { float h = max(textureLod(uMap, uvOf(p), 0.).r, 0.); return h * smoothstep(0., 10., h) * ${TALL} * swell(p); }
    vec4 fine(vec2 p) { // bicubic, so lines and slopes stay smooth up close
      vec2 q = uvOf(p) * TEX - .5, f = fract(q), i = floor(q);
      vec2 f2 = f*f, f3 = f2*f, w0 = (1. - 3.*f + 3.*f2 - f3)/6., w1 = (4. - 6.*f2 + 3.*f3)/6., w2 = (1. + 3.*f + 3.*f2 - 3.*f3)/6., w3 = f3/6.;
      vec2 a = w0 + w1, b = w2 + w3, s = (i - .5 + w1/a + 0.) / TEX, t = (i + 1.5 + w3/b) / TEX;
      return (texture(uMap, vec2(s.x,s.y))*a.x + texture(uMap, vec2(t.x,s.y))*b.x)*a.y + (texture(uMap, vec2(s.x,t.y))*a.x + texture(uMap, vec2(t.x,t.y))*b.x)*b.y;
    }
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float drawn(vec2 p) { return smoothstep(uReveal, uReveal - 140., distance(p, START)); }
    // the sheet melts into the page at its edges and in the distance
    float ends(vec2 p) { vec2 e = min(p - MIN, MIN + SIZE - p); return smoothstep(10., 170., min(e.x, e.y)) * (1. - smoothstep(uFade.x, uFade.y, distance(p, uFocus))); }`;
  const VS_LAND = COMMON + `
    layout(location=0) in vec2 a; out vec3 w;
    void main() { w = vec3(a.x, ground(a), a.y); gl_Position = uVP * vec4(w, 1); }`;
  const FS_LAND = COMMON + `
    in vec3 w; out vec4 o;
    float ink(float d, float px, float wide) { return 1. - smoothstep(wide * uPx * .5 - .5, wide * uPx * .5 + .6, abs(d) / px); }
    void main() {
      vec2 p = w.xz; vec4 m = fine(p); float h = m.r, px = max(fwidth(h), 1e-4), up = swell(p), crisp = 1. - smoothstep(2.2, 5., px);
      float land = smoothstep(-px * .6, px * .6, h), on = drawn(p);

      // the header's colours; the sea takes on a little depth as the land comes up
      vec3 sea = mix(PAPER, mix(PAPER, vec3(.868,.932,.948), smoothstep(-4., -34., h)), up);
      sea = mix(sea, SHALLOW, smoothstep(-6.2, -4.2, h));
      sea = mix(sea, SHALLOW * vec3(.90,.95,.97), smoothstep(-4., 0., h) * up);
      vec3 ground_ = mix(BUFF, vec3(.965,.935,.80), smoothstep(10., 75., h) * up);

      // sunlight: flat paper keeps its printed colour, slopes catch or lose the light
      vec3 N = normalize(vec3(-m.g * ${TALL} * up * land, 1., -m.b * ${TALL} * up * land));
      float lit = dot(N, uSun) / uSun.y, sh = 1.;
      float y0 = max(h, 0.) * smoothstep(0., 10., h) * ${TALL} * up + .6, jit = hash(gl_FragCoord.xy) * .5 + .5;
      if (up > .02) for (int i = 0; i < 18; i++) {
        float t = (float(i) + jit) * (2.2 + float(i) * .42); vec2 q = p + uSun.xz / uSun.y * t * .62;
        sh = min(sh, (y0 + t * .62 - ground(q)) / (1. + t * .10) + .55);
      }
      sh = mix(1., clamp(sh, 0., 1.), up);
      float sun = min(lit, 1.45) * mix(.18, 1., sh), shade = mix(1., .42 + .58 * sun, mix(.50, 1., land));
      shade *= 1. - .30 * smoothstep(0., 16., m.a) * land * up;
      shade *= 1. - .06 * smoothstep(.45, .8, vnoise(p * .007 + uTime * .02) * .7 + vnoise(p * .019 - uTime * .015) * .3) * up; // passing clouds
      vec3 tint = shade < 1. ? mix(mix(vec3(.42,.52,.64), vec3(.50,.41,.40), land), vec3(1), shade) : vec3(1) + (shade - 1.) * vec3(.42,.46,.62);

      vec3 c = mix(sea, ground_, land) * tint;
      // light moving over the water
      float rip = vnoise(vec2(p.x * .045 + uTime * .10, p.y * .16 - uTime * .14)) * .62 + vnoise(p * vec2(.13,.30) - uTime * .16) * .38;
      c = mix(c, vec3(1), smoothstep(.52, .86, rip) * .42 * (1. - land) * up * crisp * sh);

      // contours, coastline, and the engraver's waterlines drifting off the shore
      float f = mod(h + 3.5, 7.) - 3.5, major = step(abs(mod(h + 14., 28.) - 14.), 3.5);
      float lines = ink(f, px, mix(.8, 1.3, major)) * mix(.26, .46, major) * step(3., h) * crisp;
      if (h < 0.) for (int i = 0; i < 6; i++) lines = max(lines, ink(h + 5. + float(i) * 5.5 + float(i * i) * .6, px, .8) * .26 * crisp);
      float w0 = fract(-h * .62 - uTime * .07);
      lines = max(lines, (1. - smoothstep(.0, .16, abs(w0 - .5))) * .24 * smoothstep(-4.6, -.6, h) * (1. - land) * up * crisp);
      vec2 g = abs(mod(p - 100. + 100., 200.) - 100.) ; vec2 gp = fwidth(p);
      lines = max(lines, max(ink(100. - g.x, gp.x, .8), ink(100. - g.y, gp.y, .8)) * .13);
      c = mix(c, INK, lines * on);
      c = mix(c, INK, ink(h, px, 1.7) * .88 * on);
      c = mix(PAPER, c, mix(1., on, .0) * ends(p));
      o = vec4(c + (hash(gl_FragCoord.xy + 3.) - .5) / 160., 1);
    }`;
  const VS_SOLID = COMMON + `
    layout(location=0) in vec3 a; layout(location=1) in vec3 n; layout(location=2) in vec3 c;
    uniform mat4 uModel; uniform float uFlat; out vec3 col; out vec3 N; out vec3 w;
    void main() {
      w = (uModel * vec4(a, 1)).xyz; N = mat3(uModel) * n; col = c;
      if (uFlat > -50.) { w -= uSun * max(w.y - uFlat, 0.) / uSun.y; w.y = uFlat + .5; } // its shadow, laid on the chart
      gl_Position = uVP * vec4(w, 1);
    }`;
  const FS_SOLID = COMMON + `
    in vec3 col; in vec3 N; in vec3 w; uniform float uFlat, uShow; out vec4 o;
    void main() {
      if (uFlat > -50.) { o = vec4(.10,.15,.26, .34 * uShow * ends(w.xz)); return; }
      vec3 n = normalize(N), V = normalize(uEye - w);
      float d = max(dot(n, uSun), 0.), s = pow(max(dot(reflect(-uSun, n), V), 0.), 40.);
      vec3 c = col * (vec3(.70,.73,.78) + .10 * n.y + vec3(.44,.40,.34) * d) + s * .30;
      o = vec4(mix(PAPER, c, ends(w.xz)), uShow);
    }`;
  // ink laid on the chart: routes, wake, rings
  const VS_MARK = COMMON + `
    layout(location=0) in vec4 a; layout(location=1) in vec2 b; uniform float uWide; out vec2 q; out vec2 p;
    void main() { p = a.xy + a.zw * uWide; q = b; gl_Position = uVP * vec4(p.x, ground(p) + .4, p.y, 1); }`;
  const FS_MARK = COMMON + `
    in vec2 q; in vec2 p; uniform float uKind, uDone, uDash; uniform vec4 uCol; out vec4 o;
    void main() {
      vec4 c = uCol;
      if (uKind < .5) { // dashed ahead, solid behind
        float f = fwidth(q.y) / uDash, dash = 1. - smoothstep(.31 - f, .31 + f, abs(fract(q.y / uDash) - .5));
        c.a *= mix(dash, 1., smoothstep(uDone + .5, uDone - .5, q.y)) * (1. - smoothstep(.55, 1., abs(q.x))) * drawn(p);
      } else if (uKind < 1.5) { // wake
        float e = abs(q.x), n = vnoise(p * .5 + uTime * .3), f = fwidth(q.x) * 1.2;
        float arm = smoothstep(.80 - f, .86, e) * (1. - smoothstep(.92, .92 + f, e)), churn = (1. - smoothstep(.10, .40, e + (n - .5) * .35));
        c = mix(vec4(1,1,1, churn * .95), vec4(INK, .42), arm); c.a *= pow(1. - q.y, 1.3) * uCol.a;
      } else if (uKind < 2.5) { // rings spreading
        float d = length(q), f = fwidth(d), r = 0.;
        for (int i = 0; i < 3; i++) { float t = fract(uTime * uDash + float(i) / 3.); r = max(r, (1. - smoothstep(f * .8, f * 2.2, abs(d - t))) * (1. - t) * smoothstep(0., .15, t)); }
        c.a *= r;
      } else { // town mark: ring and dot
        float d = length(q), f = fwidth(d); c.a *= max(1. - smoothstep(.34, .34 + f, d), smoothstep(.70 - f, .70, d) * (1. - smoothstep(.92 - f, .92, d)));
        if (d < .70 && d > .34 + f) { c = vec4(PAPER, .9 * uCol.a); }
      }
      c.a *= ends(p); o = vec4(c.rgb * c.a, c.a);
    }`;
  const VS_PRINT = COMMON + `
    layout(location=0) in vec2 a; layout(location=1) in vec3 b; out vec3 q; out vec2 p;
    void main() { p = a; q = b; gl_Position = uVP * vec4(a.x, ground(a) + .4, a.y, 1); }`;
  const FS_PRINT = COMMON + `
    in vec3 q; in vec2 p; uniform sampler2D uAtlas; out vec4 o;
    void main() { o = texture(uAtlas, q.xy, -.6) * q.z * drawn(p) * ends(p); }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  function mesh(data, sizes, usage = gl.STATIC_DRAW) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer(), total = sizes.reduce((a, b) => a + b);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    let at = 0;
    sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, total * 4, at * 4); at += n; });
    return { vao, buf, count: data.length / total };
  }

  /* ---------- What is printed on the chart: names, depths, compass roses ---------- */
  const NAMES = [ // text, x, z, letter height, turn°, colour, strength
    ['VANCOUVER ISLAND', 128, 1130, 17, -4, 0, .62], ['SALT SPRING ISLAND', 236, 436, 13, 66, 0, .62], ['GALIANO ISLAND', 484, 206, 12, 52, 0, .62],
    ['MAYNE ISLAND', 700, 498, 10, 6, 0, .62], ['PENDER ISLAND', 578, 748, 10, 56, 0, .62], ['SATURNA ISLAND', 880, 690, 10, -6, 0, .62], ['PREVOST I', 405, 452, 5, 0, 0, .7],
    ['Strait of Georgia', 800, 372, 11, 40, 1, .55], ['Swanson Channel', 432, 640, 7.5, 82, 1, .55], ['Haro Strait', 640, 960, 12, -20, 1, .55], ['Trincomali Channel', 352, 236, 7.5, 55, 1, .55]
  ];
  const ROSES = [[640, 1130, 105], [812, 200, 88]];
  async function print() {
    const load = f => document.fonts.load(f, 'Aa1');
    await Promise.race([Promise.all([load('italic 400 40px "IBM Plex Mono"'), load('600 40px "Archivo"')]).catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
    const W = 2048, c = document.createElement('canvas'), x = c.getContext('2d'), V = []; c.width = c.height = W;
    const ink = '#121c22'; x.fillStyle = ink; x.textBaseline = 'middle'; x.textAlign = 'center';
    // a flat piece of the picture, laid over the ground in small squares so it follows the hills
    const lay = (cx, cz, wide, tall, turn, [u0, v0, u1, v1], strength) => {
      const nx = Math.max(1, Math.ceil(wide / 7)), nz = Math.max(1, Math.ceil(tall / 7)), C = Math.cos(turn), Q = Math.sin(turn);
      const at = (i, j) => { const a = (i/nx - .5) * wide, b = (j/nz - .5) * tall; V.push(cx + a*C - b*Q, cz + a*Q + b*C, mix(u0,u1,i/nx)/W, mix(v0,v1,j/nz)/W, strength); };
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { at(i,j); at(i+1,j); at(i,j+1); at(i,j+1); at(i+1,j); at(i+1,j+1); }
    };
    // compass rose, top left
    const O = 512; x.save(); x.translate(O, O); x.strokeStyle = x.fillStyle = '#b0207a';
    for (const [r, l] of [[496, 3], [430, 2], [300, 2]]) { x.lineWidth = l; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); }
    for (let d = 0; d < 360; d += 2) { x.save(); x.rotate(d * Math.PI / 180); const big = d % 30 === 0, mid = d % 10 === 0; x.lineWidth = big ? 4 : 2; x.beginPath(); x.moveTo(0, -496); x.lineTo(0, big ? -450 : mid ? -462 : -478); x.stroke();
      if (big) { x.font = '500 34px "IBM Plex Mono", monospace'; x.fillText(d, 0, -402); } x.restore(); }
    for (let d = 0; d < 8; d++) { x.save(); x.rotate(d * Math.PI / 4); const l = d % 2 ? 190 : 296, b = d % 2 ? 24 : 38;
      x.beginPath(); x.moveTo(0, -l); x.lineTo(b, -b); x.lineTo(0, 0); x.closePath(); x.fill(); x.lineWidth = 2.5; x.beginPath(); x.moveTo(0, -l); x.lineTo(-b, -b); x.lineTo(0, 0); x.closePath(); x.stroke(); x.restore(); }
    x.restore();
    for (const [a, b, s] of ROSES) lay(a, b, s*2, s*2, -.29, [0, 0, 1024, 1024], .62);
    // names, down the right and below
    let ty = 60, tx = 1536;
    x.fillStyle = ink;
    for (const [text, a, b, size, turn, kind, strength] of NAMES) {
      x.font = kind ? 'italic 400 72px "IBM Plex Mono", monospace' : '600 76px "Archivo", sans-serif';
      if ('letterSpacing' in x) x.letterSpacing = kind ? '2px' : '14px';
      const w = Math.min(1000, x.measureText(text).width + 30);
      x.fillText(text, tx, ty, 990);
      lay(a, b, w * size / 60, 100 * size / 60, turn * Math.PI / 180, [tx - w/2, ty - 50, tx + w/2, ty + 50], strength);
      ty += 104;
    }
    // depths, as on the header chart
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    x.font = 'italic 400 60px "IBM Plex Mono", monospace';
    const cell = n => [((n-1) % 18) * 112, 1330 + Math.floor((n-1) / 18) * 80];
    for (let n = 1; n <= 72; n++) { const [a, b] = cell(n); x.fillText(n, a + 56, b + 40); }
    const spots = [];
    for (let i = 0; i < 2600 && spots.length < 230; i++) {
      const a = mix(X0 + 40, X0 + (NX-1)*CELL - 40, rand()), b = mix(Z0 + 40, Z0 + (NZ-1)*CELL - 40, rand()), h = sample(a, b);
      if (h > -3 || spots.some(q => Math.hypot(q[0]-a, q[1]-b) < 34) || nearest(LANE, a, b, 4) < 20 || nearest(POD, a, b, 4) < 14 || Math.hypot(a - 672, b - 348) < 52) continue;
      if (ROSES.some(q => Math.hypot(q[0]-a, q[1]-b) < q[2] + 8) || NAMES.some(q => q[5] && Math.hypot(q[1]-a, q[2]-b) < q[3] * 5)) continue;
      spots.push([a, b]); const n = clamp(Math.round(-h * 1.4), 1, 72), [u, v] = cell(n);
      lay(a, b, 11.2, 8, 0, [u, v, u + 112, v + 80], .55);
    }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic'); if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return { atlas: t, sheet: mesh(new Float32Array(V), [2,3]) };
  }

  /* ---------- Camera: [scroll, look direction°, tilt°, distance, how far risen] ----------
     It stays up high, like leaning over a chart table. Tilt 90 is straight down. */
  const KEYS = [
    [0,    -4, 88, 880, 0],
    [.08,  -4, 86, 800, .05],
    [.24, -14, 52, 430, 1],
    [.40, -10, 48, 390, 1],
    [.56,   6, 47, 400, 1],
    [.72,  20, 47, 400, 1],
    [.88,  16, 48, 360, 1],
    [1,     8, 50, 310, 1]
  ];
  function curve(rows, p) {
    let i = 1; while (i < rows.length - 1 && rows[i][0] < p) i++;
    const at = j => rows[clamp(j, 0, rows.length - 1)], a = at(i-1), b = at(i), t = clamp((p - a[0]) / (b[0] - a[0]));
    return a.slice(1).map((_, n) => { const c = n + 1; // Hermite: no stops between shots
      const slope = j => { const l = at(j-1), r = at(j+1); return r[0] === l[0] ? 0 : (r[c] - l[c]) / (r[0] - l[0]); };
      const w = b[0] - a[0], t2 = t*t, t3 = t2*t;
      return (2*t3-3*t2+1)*a[c] + (t3-2*t2+t)*w*slope(i-1) + (3*t2-2*t3)*b[c] + (t3-t2)*w*slope(i);
    });
  }
  const along = (Q, t) => { const f = clamp(t) * (Q.length - 1), i = Math.min(Q.length - 2, Math.floor(f)), k = f - i, a = Q[i], b = Q[i+1]; return [mix(a[0], b[0], k), mix(a[1], b[1], k), Math.atan2(b[1]-a[1], b[0]-a[0])]; };
  const place = (x, y, z, heading, pitch = 0, s = 1) => { // local +x points along heading
    const c = Math.cos(heading), n = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return [c*cp*s, sp*s, n*cp*s, 0, -c*sp*s, cp*s, -n*sp*s, 0, -n*s, 0, c*s, 0, x, y, z, 1];
  };

  /* ---------- Set-up and drawing ---------- */
  let P, M, map, sheet, scale = 1, ready = false;
  const labels = [...section.querySelectorAll('[data-at]')].map(el => ({ el, at: el.dataset.at.split(',').map(Number) }));

  async function setup() {
    const field = await buildField();
    const pause = () => new Promise(r => setTimeout(r));
    P = {};
    for (const [name, vs, fs] of [['land', VS_LAND, FS_LAND], ['solid', VS_SOLID, FS_SOLID], ['mark', VS_MARK, FS_MARK], ['print', VS_PRINT, FS_PRINT]]) { P[name] = program(vs, fs); await pause(); }
    map = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NX, NZ, 0, gl.RGBA, gl.FLOAT, field);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    await pause();
    // one smooth sheet for land and sea together
    const step = Math.min(innerWidth, innerHeight) < 700 ? 2 : 1, nx = (NX-1) / step + 1, nz = (NZ-1) / step + 1, V = new Float32Array(nx * nz * 2), I = new Uint32Array((nx-1) * (nz-1) * 6);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) { V[k++] = X0 + i * CELL * step; V[k++] = Z0 + j * CELL * step; }
    for (let j = 0, k = 0; j < nz-1; j++) for (let i = 0; i < nx-1; i++) { const a = j*nx + i; I.set([a, a+1, a+nx, a+nx, a+1, a+nx+1], k); k += 6; }
    const land = mesh(V, [2]); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); land.count = I.length;
    await pause();
    const solid = d => mesh(d, [3,3,3]);
    const line = Q => { // [x, z, sideways x, z | side, distance along]
      const v = []; let len = 0;
      const nrm = i => { const a = Q[Math.max(0,i-1)], b = Q[Math.min(Q.length-1,i+1)], l = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1; return [-(b[1]-a[1])/l, (b[0]-a[0])/l]; };
      for (let i = 0; i < Q.length - 1; i++) { const a = Q[i], b = Q[i+1], n = nrm(i), m = nrm(i+1), l = Math.hypot(b[0]-a[0], b[1]-a[1]);
        for (const [q, k, s, d] of [[a,n,1,len],[a,n,-1,len],[b,m,1,len+l],[b,m,1,len+l],[a,n,-1,len],[b,m,-1,len+l]]) v.push(q[0], q[1], k[0]*s, k[1]*s, s, d);
        len += l; }
      return Object.assign(mesh(new Float32Array(v), [4,2]), { len });
    };
    M = { land, ferry: solid(ferryShape()), ferryShade: solid(ferryShape(true)), orca: solid(orcaShape()), light: solid(lightShape()), road: line(ROAD), lane: line(LANE), pod: line(POD), walk: line(WALK),
      wake: mesh(new Float32Array(180 * 6), [4,2], gl.DYNAMIC_DRAW), quads: mesh(new Float32Array(120 * 6), [4,2], gl.DYNAMIC_DRAW) };
    sheet = await print();
    gl.bindVertexArray(null);
    ready = true;
  }

  const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const times = (A, B) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let q = 0; q < 4; q++) for (let k = 0; k < 4; k++) o[c*4+q] += A[k*4+q] * B[c*4+k]; return o; };

  function draw(p, time, arrive = 1) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.8e6 / (w * h))) * scale;
    const cw = Math.max(2, Math.round(w * dpr)), ch = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const tall = w < h;

    /* where everything is */
    const drive = smooth(.10, .36, p), sail = smooth(.36, .93, p), toBoat = smooth(.28, .42, p), toDoor = smooth(.84, 1, p), intro = smooth(0, .20, p);
    const [bx, bz, bh] = along(LANE, sail), road = along(ROAD, drive);
    let fx = mix(mix(462, road[0], intro), bx, toBoat), fz = mix(mix(1015, road[1], intro), bz, toBoat);
    fx = mix(fx, 640, toDoor); fz = mix(fz, 396, toDoor);
    const [yawD, tiltD, dist, rise] = curve(KEYS, p), up = clamp(rise);
    const rad = Math.PI / 180, yaw = (yawD + Math.sin(time * .15) * .7) * rad, tilt = clamp(tiltD + Math.sin(time * .11) * .4, 5, 89) * rad, D = dist * (tall ? 1.12 : 1);
    const swell = (x, z) => smooth(0, 1, up * 1.9 - Math.hypot(x - 395, z - 1290) * .0007), ground = (x, z) => { const h = Math.max(sample(x, z), 0); return h * smooth(0, 10, h) * TALL * swell(x, z); };
    const sunAz = mix(268, 326, p) * rad, sunEl = mix(27, 36, p) * rad; // from the upper left, as maps are shaded
    const sun = [Math.sin(sunAz)*Math.cos(sunEl), Math.sin(sunEl), -Math.cos(sunAz)*Math.cos(sunEl)];
    const F = [fx, 0, fz], dir = [Math.sin(yaw)*Math.cos(tilt), -Math.sin(tilt), -Math.cos(yaw)*Math.cos(tilt)];
    const eye = [F[0]-dir[0]*D, F[1]-dir[1]*D, F[2]-dir[2]*D];

    const f = dir, r = [Math.cos(yaw), 0, Math.sin(yaw)], u = cross(r, f);
    const V = [r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -dot(r,eye),-dot(u,eye),dot(f,eye),1];
    const zoom = 1 / Math.tan(.34), n = 30, fr = 3200, shift = tall ? .20 : .24;
    const VP = times([zoom*h/w,0,0,0, 0,zoom,0,0, 0,shift,(fr+n)/(n-fr),-1, 0,0,2*fr*n/(n-fr),0], V);

    const use = g => { const q = g.u; gl.useProgram(g.p);
      gl.uniformMatrix4fv(q.uVP, false, VP); gl.uniform2f(q.uFocus || null, F[0], F[2]); gl.uniform2f(q.uFade || null, D * 1.0 + 200, D * 1.6 + 420);
      gl.uniform3f(q.uEye || null, ...eye); gl.uniform3f(q.uSun || null, ...sun); gl.uniform1f(q.uRise || null, up); gl.uniform1f(q.uTime || null, time);
      gl.uniform1f(q.uReveal || null, arrive * 1700); gl.uniform1f(q.uPx || null, dpr); gl.uniform1i(q.uMap || null, 0); gl.uniform1i(q.uAtlas || null, 1); return q; };
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sheet.atlas); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, map);
    gl.viewport(0, 0, cw, ch); gl.clearColor(.984, .984, .969, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND);

    use(P.land); gl.bindVertexArray(M.land.vao); gl.drawElements(gl.TRIANGLES, M.land.count, gl.UNSIGNED_INT, 0);

    /* printed and drawn on the chart */
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    use(P.print); gl.bindVertexArray(sheet.sheet.vao); gl.drawArrays(gl.TRIANGLES, 0, sheet.sheet.count);
    const q = use(P.mark), wide = D * .0021;
    const mark = (m, kind, col, done = 0, dash = 12, thick = 1, count) => { gl.uniform1f(q.uKind, kind); gl.uniform4f(q.uCol, ...col); gl.uniform1f(q.uDone, done); gl.uniform1f(q.uDash, dash); gl.uniform1f(q.uWide, wide * thick); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, count || m.count); };
    const disc = (x, z, s) => [[1,-1],[-1,-1],[1,1],[1,1],[-1,-1],[-1,1]].flatMap(([a, b]) => [x + a*s, z + b*s, 0, 0, a, b]);
    const discs = (list, kind, col, speed) => { if (!list.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, M.quads.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(list.flat())); mark(M.quads, kind, col, 0, speed, 1, list.length * 6); };
    const gap = D * .026;
    mark(M.pod, 0, [...INK, .55], -9, gap * .8, .8);
    mark(M.road, 0, [...INK, .85], drive * M.road.len, gap, 1.1);
    mark(M.lane, 0, [...PINK, .95], sail * M.lane.len, gap, 1.25);
    mark(M.walk, 0, [...PINK, .95], -9, gap * .45, 1.1);
    // wake
    const strip = [], tail = Math.min(sail, .22), N = 24;
    const edge = i => { const g = i / N, [x, z, a] = along(LANE, sail - g * tail), k = 5 + g * 20; return [x - Math.cos(a) * 14, z - Math.sin(a) * 14, -Math.sin(a) * k, Math.cos(a) * k, g]; };
    for (let i = 0; i < N; i++) { const a = edge(i), b = edge(i + 1); for (const [e, s] of [[a,1],[a,-1],[b,1],[b,1],[a,-1],[b,-1]]) strip.push(e[0]+e[2]*s, e[1]+e[3]*s, 0, 0, s, e[4]); }
    gl.bindBuffer(gl.ARRAY_BUFFER, M.wake.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(strip));
    mark(M.wake, 1, [1, 1, 1, up * smooth(0, .05, sail) * (1 - smooth(.95, 1, sail))], 0, 1, 1, N * 6);

    /* things standing on it */
    const solids = []; // mesh, matrix, height its shadow falls on
    const grown = smooth(.1, .8, up), seen = smooth(.02, .12, up);
    solids.push([M.ferry, place(bx, Math.sin(time * 1.3) * .2, bz, bh, Math.sin(time * .9) * .008, mix(1.25, 1, grown)), 0, M.ferryShade]);
    const door = ground(...BAKERY);
    solids.push([M.light, place(BAKERY[0], door + Math.abs(Math.sin(time * 1.1)) * 1.2, BAKERY[1], 0, 0, mix(.9, 1.12, toDoor)), door]);
    const rings = [];
    [[0,0,1.35],[-15,9,1],[-11,-11,1.1],[-28,-2,.72],[-31,12,.95]].forEach(([back, side, size], i) => { // J pod, coming up to breathe in turn
      const [x, z, a] = along(POD, (time * .012 + back * .0023 + 10) % 1), beat = time * .8 - i * .9, y = (-2.5 + Math.sin(beat) * 2.6) * size;
      const X = x - Math.sin(a) * side, Z = z + Math.cos(a) * side;
      solids.push([M.orca, place(X, y, Z, a, Math.cos(beat) * .26, size), 0]);
      if (Math.sin(beat) > -.4) rings.push(disc(X, Z, 13 * size));
    });
    discs(rings, 2, [...INK, .26 * seen], .35);
    discs([disc(BAKERY[0], BAKERY[1], 34)], 2, [...PINK, .75], .22);
    discs([disc(395, 1290, D * .011), disc(LANE[0][0], LANE[0][1], D * .007)], 3, [...INK, .95], 1);
    if (p < .40 && drive > 0) discs([disc(road[0], road[1], D * .0085)], 3, [...PINK, 1 - smooth(.36, .40, p)], 1);

    gl.enable(gl.DEPTH_TEST);
    const g = use(P.solid);
    const each = flat => { for (const [body, at, floor, outline] of solids) { const m = flat && outline || body; gl.uniform1f(g.uFlat, flat ? floor : -99); gl.uniform1f(g.uShow, 1); gl.uniformMatrix4fv(g.uModel, false, at); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); } };
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); each(true);
    gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); each(false);
    gl.bindVertexArray(null);

    /* lettering that stays upright */
    const words = steps[0].parentElement.parentElement.offsetHeight;
    for (const { el, at } of labels) {
      const pod = el.dataset.follow === 'pod', [x, z] = pod ? along(POD, (time * .012 + 10) % 1) : at, y = ground(x, z) + at[2] * mix(.4, 1, up);
      const c = [0,1,3].map(i => VP[i]*x + VP[4+i]*y + VP[8+i]*z + VP[12+i]), sx = (c[0]/c[2]+1)/2*w + (el.classList.contains('is-light') ? 7 * zoom * h / 2 / c[2] : 0), sy = (1-c[1]/c[2])/2*h;
      el.style.opacity = c[2] > 0 && sx > 4 && sx < w - 30 && sy > words + 18 && sy < h - 10 && Math.hypot(x-F[0], z-F[2]) < D * 1.1 + 200 ? arrive > .9 ? 1 : 0 : 0;
      el.style.transform = 'translate(' + Math.min(sx, w - el.offsetWidth - 22).toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
    }
  }

  /* ---------- Scrolling ---------- */
  const stage = canvas.parentElement;
  const progress = () => {
    const r = section.getBoundingClientRect(), s = stage.offsetHeight;
    return clamp((innerHeight - s - r.top) / (r.height - s));
  };
  const caption = p => steps.forEach((li, i) => li.classList.toggle('on', i === (p < .36 ? 0 : p < .88 ? 1 : 2)));
  let near = false, running = false, shown = 0, last = 0, slow = 0, frames = -30, before = 0;
  function frame(now) {
    if (!near) { running = false; return; }
    const dt = Math.min(.1, (now - last) / 1000 || .016); last = now;
    shown += (progress() - shown) * (1 - Math.exp(-dt * 6)); // a little weight to the camera
    caption(shown);
    draw(shown, now / 1000, clamp((innerHeight - section.getBoundingClientRect().top) / innerHeight));
    // Slower device: lower the resolution rather than stutter. If that doesn't help
    // (a phone capped at 30fps to save battery), put it back and leave it alone.
    if (++frames > 0 && before >= 0) slow += dt;
    if (frames === 40 && before >= 0) {
      const each = slow / 40;
      if (before && each > before * .9) { scale = Math.min(1, scale / .8); before = -1; }
      else if (each > .022 && scale > .55) { scale *= .8; before = each; }
      else before = 0;
      slow = 0; frames = -5;
    }
    requestAnimationFrame(frame);
  }
  const start = () => { if (ready && near && !running && !still) { running = true; last = performance.now(); shown = progress(); requestAnimationFrame(frame); } };
  let begun = false;
  new IntersectionObserver(e => {
    if (!e[0].isIntersecting || begun) return;
    begun = true;
    setup().then(() => {
      canvas.classList.add('ready');
      if (still) { const once = () => draw(.93, 4); once(); addEventListener('resize', once); }
      start();
    }).catch(err => { console.error(err); section.classList.add('no-3d'); });
  }, { rootMargin: '250% 0px' }).observe(section);
  new IntersectionObserver(e => { near = e[0].isIntersecting; start(); }).observe(stage);
  canvas.addEventListener('webglcontextlost', () => { near = false; section.classList.add('no-3d'); });
})();
