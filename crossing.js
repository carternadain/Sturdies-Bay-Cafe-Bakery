/* The crossing: a real-time 3D version of the chart at the top of the page.
   The islands start flat, rise out of the paper as stacked contour layers, and
   scrolling flies the camera from Victoria to Sturdies Bay behind the ferry.
   Plain WebGL2, no libraries. Everything is generated here: no image files.

   Units: map units, x = east, z = south, y = up. The ferry is about 48 long. */
(function () {
  const section = document.getElementById('crossing');
  if (!section) return;
  const canvas = section.querySelector('canvas');
  const steps = [...section.querySelectorAll('li')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { section.classList.add('no-3d'); return; }
  if (still) section.classList.add('is-still');

  /* ---------- Map ---------- */
  const LAYER = 6.5;               // thickness of one contour layer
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
  const LANE = even(bezier([[372,762],[400,700],[425,650],[430,590],[435,520],[455,440],[520,412],[556,398],[585,412],[612,404]], 40), 200);
  const BAKERY = [628, 366], HOUSES = [[372,1262],[398,1246],[424,1262],[352,1286],[378,1300],[416,1296],[430,1230],[360,1236],[396,1318],[346,1318]];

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
      h = Math.max(h, d > 0 ? tall * (1 - Math.exp(-d / slope)) * (.35 + 1.15 * fbm(x*.013+20, z*.013)) : d * .42);
    }
    // gentle ground along the road, in town and around the bakery; open water in the ferry lane
    if (x > 260 && x < 520 && z > 740 && h > 0) {
      const low = Math.min(nearest(ROAD, x, z, 4), Math.hypot(x-395, z-1275) - 40);
      h = Math.min(h, mix(4, 90, smooth(12, 110, low)));
    }
    const b = Math.hypot(x - BAKERY[0], z - BAKERY[1]);
    if (b < 95) { h = Math.min(h, mix(5, 60, smooth(20, 95, b))); if (b < 15) h = Math.max(h, 4); }
    if (x > 330 && x < 660 && z > 370 && z < 800) {
      const l = nearest(LANE, x, z, 4);
      if (l < 34) h = Math.min(h, mix(-14, 12, smooth(8, 34, l)));
    }
    return h;
  }

  /* ---------- Building the model, in small slices so scrolling never stalls ---------- */
  const H = new Float32Array(NX * NZ);
  const sample = (x, z) => H[clamp(Math.round((z-Z0)/CELL), 0, NZ-1) * NX + clamp(Math.round((x-X0)/CELL), 0, NX-1)];
  const levelAt = (x, z) => Math.floor(sample(x, z) / LAYER);
  let sliceStart = 0;
  const breathe = () => performance.now() - sliceStart > 9 ? new Promise(r => setTimeout(() => { sliceStart = performance.now(); r(); })) : null;

  async function buildTerrain() {
    sliceStart = performance.now();
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) H[j*NX+i] = heightAt(X0 + i*CELL, Z0 + j*CELL);
      await breathe();
    }
    const V = []; // x, z, layer, kind (0 top, 1 wall top, 2 wall foot), normal x, z
    let top = 0; for (const h of H) top = Math.max(top, h);
    for (let k = Math.ceil(top / LAYER) - 1; k >= 0; k--) { // highest first: hidden pixels are skipped
      const L = k * LAYER;
      const tri = (a, b, c) => { for (const p of [a, b, c]) V.push(p[0], p[1], k, 0, 0, 0); };
      const wall = (a, b) => { // land lies to the left of a→b
        const dx = b[0]-a[0], dz = b[1]-a[1], l = Math.hypot(dx, dz) || 1, nx = dz/l, nz = -dx/l;
        const p = (q, kind) => V.push(q[0], q[1], k, kind, nx, nz);
        p(a,1); p(b,1); p(a,2); p(b,1); p(b,2); p(a,2);
      };
      for (let j = 0; j < NZ - 1; j++) {
        const z = Z0 + j*CELL; let run = -1;
        for (let i = 0; i < NX; i++) {
          const o = j*NX + i;
          const v = i < NX-1 ? [H[o]-L, H[o+1]-L, H[o+NX+1]-L, H[o+NX]-L] : [-1,-1,-1,-1];
          const full = v[0] > 0 && v[1] > 0 && v[2] > 0 && v[3] > 0;
          const x = X0 + i*CELL;
          if (full) { if (run < 0) run = x; continue; }
          if (run >= 0) { tri([run,z],[x,z],[x,z+CELL]); tri([run,z],[x,z+CELL],[run,z+CELL]); run = -1; }
          if (!(v[0] > 0 || v[1] > 0 || v[2] > 0 || v[3] > 0)) continue;
          // clip the square against the contour
          const c = [[x,z],[x+CELL,z],[x+CELL,z+CELL],[x,z+CELL]], poly = [], cuts = [];
          for (let e = 0; e < 4; e++) {
            const n = (e+1) % 4;
            if (v[e] > 0) poly.push(c[e]);
            if ((v[e] > 0) !== (v[n] > 0)) {
              const t = v[e] / (v[e] - v[n]), p = [mix(c[e][0], c[n][0], t), mix(c[e][1], c[n][1], t)];
              poly.push(p); cuts.push([p, v[e] > 0]);
            }
          }
          for (let q = 1; q < poly.length - 1; q++) tri(poly[0], poly[q], poly[q+1]);
          for (let q = 0; q < cuts.length; q++) if (cuts[q][1]) wall(cuts[q][0], cuts[(q+1) % cuts.length][0]);
        }
        await breathe();
      }
    }
    return new Float32Array(V);
  }

  // Solid shapes: x, y, z, normal, colour
  const INK = [.075,.115,.14], WHITE = [.985,.985,.965], PINK = [.69,.125,.48], GLASS = [.17,.27,.32], WOOD = [.52,.44,.33];
  function shape() {
    const v = [];
    const face = (pts, col) => {
      const [a, b, c] = pts, u = [0,1,2].map(i=>b[i]-a[i]), w = [0,1,2].map(i=>c[i]-a[i]);
      const n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]], l = Math.hypot(...n) || 1;
      for (let i = 1; i < pts.length-1; i++) for (const p of [pts[0], pts[i], pts[i+1]]) v.push(...p, n[0]/l, n[1]/l, n[2]/l, ...col);
    };
    const prism = (ring, y0, y1, side, lid, flare = 1) => { // ring runs clockwise seen from above
      const lo = ring.map(p => [p[0], y0, p[1]]), hi = ring.map(p => [p[0]*flare, y1, p[1]*flare]);
      ring.forEach((_, i) => { const n = (i+1) % ring.length; face([lo[n], lo[i], hi[i], hi[n]], side); });
      face(hi.slice().reverse(), lid || side);
    };
    const box = (x0, x1, y0, y1, z0, z1, side, lid) => prism([[x0,z0],[x1,z0],[x1,z1],[x0,z1]], y0, y1, side, lid);
    return { v, face, prism, box, data: () => new Float32Array(v) };
  }
  function ferryShape() {
    const s = shape();
    const ring = (l, w) => [[-l,0],[-l*.8,-w*.78],[-l*.45,-w],[l*.45,-w],[l*.8,-w*.78],[l,0],[l*.8,w*.78],[l*.45,w],[-l*.45,w],[-l*.8,w*.78]];
    s.prism(ring(23, 6), -1.5, 3.4, INK, INK, 1.05);
    s.prism(ring(24.3, 6.4), 3.4, 4.3, PINK, PINK);
    s.prism(ring(23.2, 6.1), 4.3, 8.2, WHITE, WHITE);
    s.prism(ring(23.3, 6.25), 5.6, 6.9, GLASS, GLASS);
    s.box(-16, 16, 8.2, 11.4, -5.2, 5.2, WHITE, WHITE);
    s.box(-15.4, 15.4, 9.4, 10.5, -5.32, 5.32, GLASS, GLASS);
    for (const d of [-1, 1]) {
      s.box(d*13-2.4, d*13+2.4, 11.4, 14.2, -4.4, 4.4, WHITE, WHITE);
      s.box(d*13-2.55, d*13+2.55, 12.4, 13.4, -4.2, 4.2, GLASS, GLASS);
    }
    s.box(-3.4, 3.4, 11.4, 17, -1.7, 1.7, INK, INK);
    s.box(-3.5, 3.5, 13.8, 15.2, -1.8, 1.8, PINK, PINK);
    for (const z of [-4.2, 4.2]) for (const x of [-7, 7]) s.box(x-2.4, x+2.4, 11.4, 12.3, z-.7, z+.7, PINK, PINK);
    s.box(-.2, .2, 17, 21, -.2, .2, INK, INK);
    return s.data();
  }
  function houseShape(wall, roof, big) {
    const s = shape(), l = 6, w = 4.4, h = 5.4, r = 9.6;
    s.box(-l, l, -4, h, -w, w, wall, wall);
    const e = .9;
    s.face([[-l-e,h-.6,w+e],[l+e,h-.6,w+e],[l+e,r,0],[-l-e,r,0]], roof);
    s.face([[l+e,h-.6,-w-e],[-l-e,h-.6,-w-e],[-l-e,r,0],[l+e,r,0]], roof);
    for (const d of [1, -1]) s.face(d > 0 ? [[l,h,w],[l,h,-w],[l,r-.6,0]] : [[-l,h,-w],[-l,h,w],[-l,r-.6,0]], wall);
    if (big) {
      s.box(-4.6, 1.4, 1.2, 4, w, w+.12, GLASS, GLASS);
      s.box(2.4, 4.6, 0, 4, w, w+.12, INK, INK);
      s.box(-5.2, 5.2, 4.2, 4.7, w, w+2.4, WHITE, PINK);
      s.box(2.2, 3.8, 6, 11.8, -2.6, -1, INK, INK);
    }
    return s.data();
  }
  function treeShape() {
    const s = shape(), g = [.115,.205,.21];
    const cone = (r, y0, y1) => { for (let i = 0; i < 6; i++) { const a = i*Math.PI/3, b = a + Math.PI/3;
      s.face([[Math.cos(b)*r,y0,Math.sin(b)*r],[Math.cos(a)*r,y0,Math.sin(a)*r],[0,y1,0]], g); } };
    cone(.36, .06, .62); cone(.25, .4, 1);
    return s.data();
  }
  function orcaShape() {
    const s = shape();
    const ball = (cx, cy, cz, rx, ry, rz, paint) => {
      const P = (a, b) => [cx + rx*Math.cos(a), cy + ry*Math.sin(a)*Math.cos(b), cz + rz*Math.sin(a)*Math.sin(b)];
      for (let i = 0; i < 10; i++) for (let j = 0; j < 12; j++) {
        const a = i*Math.PI/10, a2 = (i+1)*Math.PI/10, b = j*Math.PI/6, b2 = (j+1)*Math.PI/6;
        s.face([P(a,b), P(a,b2), P(a2,b2), P(a2,b)], paint(Math.cos((b+b2)/2)));
      }
    };
    ball(0, 0, 0, 7, 1.9, 1.8, up => up < -.45 ? WHITE : INK);
    for (const d of [-1, 1]) ball(4.3, .75, d*1.2, 1, .42, .3, () => WHITE);
    const fin = [[1.6,1.4],[.2,6.6],[-.6,6.4],[-1.5,1.4]];
    for (const d of [-1, 1]) s.face((d > 0 ? fin : fin.slice().reverse()).map(p => [p[0]-.4, p[1], d*.18*(p[1] < 2 ? 1 : 0)]), INK);
    s.face([[-6.3,.2,0],[-8.8,.5,-2.6],[-8,.3,0],[-8.8,.5,2.6]], INK);
    s.face([[-8.8,.5,2.6],[-8,.3,0],[-8.8,.5,-2.6],[-6.3,.2,0]], INK);
    return s.data();
  }

  /* ---------- Shaders ---------- */
  const COMMON = `#version 300 es
    precision highp float;
    uniform mat4 uVP; uniform vec2 uFocus, uFade; uniform float uRise, uTime; uniform sampler2D uMap;
    const float S = ${LAYER.toFixed(2)};
    const vec3 PAPER = vec3(.984,.984,.969), INK = vec3(.07,.11,.133), SUN = vec3(-.72,.5,.48);
    float land(vec2 p) { return texture(uMap, (p - vec2(${X0-CELL/2},${Z0-CELL/2})) / vec2(${NX*CELL},${NZ*CELL})).r; }
    float lid(float k) { return uRise * (k + .6) * S + k * .15 + .12; }
    vec3 haze(vec3 c, vec2 p) { return mix(c, PAPER, smoothstep(uFade.x, uFade.y, distance(p, uFocus))); }
    float lit(vec3 w) { // is a taller layer between here and the sun?
      float s = 0.;
      for (int i = 1; i <= 14; i++) {
        float t = float(i) * 3.2, h = land(w.xz + normalize(SUN.xz) * t);
        if (h > 0.) s = max(s, smoothstep(0., 1.6, lid(floor(h / S)) - w.y - t * .52));
      }
      return 1. - s * uRise;
    }`;
  const VS_LAND = COMMON + `
    layout(location=0) in vec4 a; layout(location=1) in vec2 n;
    out vec3 w; flat out float k; flat out vec3 N; out float foot;
    void main() {
      k = a.z; foot = a.w > 1.5 ? 1. : 0.;
      float y = a.w < 1.5 ? lid(k) : (k > .5 ? lid(k - 1.) : -.6);
      w = vec3(a.x, y, a.y); N = a.w < .5 ? vec3(0,1,0) : vec3(n.x, 0, n.y);
      gl_Position = uVP * vec4(w, 1);
    }`;
  const FS_LAND = COMMON + `
    in vec3 w; flat in float k; flat in vec3 N; in float foot; out vec4 o;
    void main() {
      float t = clamp(k / 11., 0., 1.);
      vec3 c = mix(vec3(.925,.875,.69), vec3(.80,.66,.42), t);
      if (N.y > .5) {
        float h = land(w.xz), e = max(fwidth(h), 1e-4);
        c *= mix(.70, 1.03, lit(w));
        float far = smoothstep(uFade.y, uFade.x * .5, distance(w.xz, uFocus));
        float line = 1. - smoothstep(k < .5 ? 1.2 : .5, k < .5 ? 2.2 : 1.4, (h - k * S) / e);
        c = mix(c, INK, line * (k < .5 ? .9 : .42) * far);
      } else {
        c *= vec3(.70,.67,.64) + .34 * max(dot(N, normalize(SUN)), 0.) - .10 * foot;
      }
      o = vec4(haze(c, w.xz), 1);
    }`;
  const VS_SEA = COMMON + `
    layout(location=0) in vec2 a; out vec3 w;
    void main() { w = vec3(a.x, 0., a.y); gl_Position = uVP * vec4(w, 1); }`;
  const FS_SEA = COMMON + `
    in vec3 w; out vec4 o;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    void main() {
      vec2 p = w.xz;
      vec2 swell = vec2(sin(p.y * .09 + uTime * .8), cos(p.x * .08 + uTime * .7)) * 1.5;
      float d = -land(p + swell), px = max(fwidth(d), 1e-4), away = distance(p, uFocus);
      float near = 1. - smoothstep(uFade.x * .6, uFade.y * .8, away);
      vec3 chart = mix(vec3(.81,.894,.925), PAPER, smoothstep(8. - px, 8. + px, d));
      vec3 live = vec3(.80,.905,.925);
      float line = 0.;
      for (int i = 0; i < 5; i++) {
        float at = 7. + float(i * i) * 3.2 + float(i) * 6.;
        live = mix(live, live * vec3(.905,.962,.974), smoothstep(at - px, at + px, d));
        line = max(line, 1. - smoothstep(.4, 1.3, abs(d - at) / px));
      }
      vec3 c = mix(chart, live, uRise);
      c = mix(c, INK, line * mix(.26, .15, uRise) * near * (1. - smoothstep(1., 6., px)));
      // surf along the shore, and light catching the tops of the waves
      float surf = 1. - smoothstep(.5, 1.3, abs(d - 1.6 - sin(uTime * 1.1 + p.x * .06 + p.y * .05) * .9));
      float crest = vnoise(vec2(p.x * .10 + uTime * .22, p.y * .42 - uTime * .30)) * vnoise(p * .05 + 9. - uTime * .05);
      float glint = smoothstep(.50, .54, crest) * smoothstep(2., 9., d);
      c = mix(c, vec3(1), max(surf * .85, glint * .75) * uRise * near);
      c *= mix(1., .80, (1. - lit(w)) * step(0., d + 2.));
      o = vec4(haze(c, p), 1);
    }`;
  const VS_SOLID = COMMON + `
    layout(location=0) in vec3 a; layout(location=1) in vec3 n; layout(location=2) in vec3 c; layout(location=3) in vec4 inst;
    uniform mat4 uModel; uniform float uMany; out vec3 col; out vec3 w;
    void main() {
      vec3 N;
      if (uMany > .5) {
        float s = inst.z * smoothstep(0., 1., clamp(uRise * 2.2 - fract(inst.x * .37) * 1.2, 0., 1.));
        w = vec3(inst.x, lid(inst.w), inst.y) + a * s; N = n;
      } else { w = (uModel * vec4(a, 1)).xyz; N = normalize(mat3(uModel) * n); }
      vec3 L = normalize(SUN);
      col = c * (.62 + .44 * max(dot(N, L), 0.)) + vec3(.05,.09,.09) * max(N.y, 0.) + (uMany > .5 ? vec3(.10,.15,.12) * max(dot(N, L), 0.) : vec3(0));
      gl_Position = uVP * vec4(w, 1);
    }`;
  const FS_SOLID = COMMON + `in vec3 col; in vec3 w; out vec4 o; void main() { o = vec4(haze(min(col, 1.), w.xz), 1); }`;
  // flat marks on the chart: dashed routes, the wake, the ferry's shadow, the light over the bakery
  const VS_MARK = COMMON + `
    layout(location=0) in vec4 a; layout(location=1) in vec2 b; uniform float uKind; out vec2 q; out vec3 w;
    void main() { w = vec3(a.x, (a.w < 0. ? 0. : lid(a.w)) + .35 + a.y, a.z); q = b; gl_Position = uVP * vec4(w, 1); }`;
  const FS_MARK = COMMON + `
    in vec2 q; in vec3 w; uniform float uKind; uniform vec4 uCol; out vec4 o;
    void main() {
      vec4 c = uCol;
      if (uKind > .5 && uKind < 1.5) { // wake: q.x across (-1..1), q.y age (0..1)
        float e = abs(q.x), churn = .5 + .5 * sin(q.y * 70. - uTime * 5. + e * 5.);
        c.a *= (1. - q.y) * max(smoothstep(.70, .82, e) * (1. - smoothstep(.93, 1., e)), (1. - smoothstep(.10, .34, e)) * (.45 + .4 * churn));
      } else if (uKind > 1.5) c.a *= (1. - q.y) * (1. - q.x * q.x) * (.8 + .2 * sin(uTime * 2.2));
      c.a *= 1. - smoothstep(uFade.x, uFade.y, distance(w.xz, uFocus));
      o = c;
    }`;
  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  function mesh(data, sizes, usage = gl.STATIC_DRAW) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer(), stride = sizes.reduce((a, b) => a + b);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    let o = 0;
    sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4); o += n; });
    return { vao, buf, count: data.length / stride };
  }

  /* ---------- Camera: [scroll, look direction°, tilt°, distance, how far risen] ---------- */
  const KEYS = [
    [0,    -6, 87, 900, 0],
    [.07,  -4, 78, 760, .12],
    [.18,  10, 40, 380, 1],
    [.33, -14, 24, 270, 1],
    [.43,  18, 15, 175, 1],
    [.56,  52, 12, 150, 1],
    [.68,  30, 13, 165, 1],
    [.80,  72, 15, 160, 1],
    [.91,  60, 18, 160, 1],
    [1,    50, 21, 150, 1]
  ];
  function camera(p) {
    let i = 1; while (i < KEYS.length - 1 && KEYS[i][0] < p) i++;
    const at = j => KEYS[clamp(j, 0, KEYS.length - 1)], a = at(i-1), b = at(i), t = clamp((p - a[0]) / (b[0] - a[0]));
    return [1,2,3,4].map(c => { // Hermite: no stops between shots
      const slope = j => { const l = at(j-1), r = at(j+1); return r[0] === l[0] ? 0 : (r[c] - l[c]) / (r[0] - l[0]); };
      const w = b[0] - a[0], t2 = t*t, t3 = t2*t;
      return (2*t3-3*t2+1)*a[c] + (t3-2*t2+t)*w*slope(i-1) + (3*t2-2*t3)*b[c] + (t3-t2)*w*slope(i);
    });
  }
  const along = (P, u) => {
    const f = clamp(u) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), t = f - i;
    return [mix(P[i][0], P[i+1][0], t), mix(P[i][1], P[i+1][1], t), Math.atan2(P[i+1][1]-P[i][1], P[i+1][0]-P[i][0])];
  };
  const place = (x, y, z, heading, pitch = 0, s = 1) => { // local +x points along heading
    const c = Math.cos(heading), n = Math.sin(heading), a = Math.cos(pitch), b = Math.sin(pitch);
    return [c*a*s, b*s, n*a*s, 0, -c*b*s, a*s, -n*b*s, 0, -n*s, 0, c*s, 0, x, y, z, 1];
  };

  /* ---------- Set-up and drawing ---------- */
  let P, M, trees, treeCount, dashes, wake, light, scale = 1, ready = false;
  const labels = [...section.querySelectorAll('[data-at]')].map(el => ({ el, at: el.dataset.at.split(',').map(Number) }));

  async function setup() {
    const terrain = await buildTerrain();
    P = { land: program(VS_LAND, FS_LAND), sea: program(VS_SEA, FS_SEA), solid: program(VS_SOLID, FS_SOLID), mark: program(VS_MARK, FS_MARK) };
    await new Promise(r => setTimeout(r));
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, NX, NZ, 0, gl.RED, gl.FLOAT, H);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const solid = d => mesh(d, [3,3,3]);
    M = {
      land: mesh(terrain, [4,2]),
      sea: mesh(new Float32Array([-2600,-2600, 3600,-2600, 3600,4200, -2600,-2600, 3600,4200, -2600,4200]), [2]),
      ferry: solid(ferryShape()), bakery: solid(houseShape(WHITE, PINK, true)), house: solid(houseShape([.95,.93,.86], INK)), orca: solid(orcaShape())
    };
    const s = shape(); s.box(-15, 9, -2, 2.6, -2.2, 2.2, WOOD, [.80,.74,.62]); for (const x of [-13,-7,-1,5]) for (const z of [-2.6,2.6]) s.box(x-.5, x+.5, -3, 4.6, z-.5, z+.5, INK, INK);
    M.dock = solid(s.data());
    const b = shape(); b.face([[0,0,.7],[0,0,-.7],[-.6,0,-4]], INK); b.face([[-.6,0,-4],[0,0,-.7],[0,0,.7]], INK); M.wing = solid(b.data());

    // Forest: rooted on a layer, clear of its edges, the road, town and bakery
    const T = [];
    for (let n = 0; n < 26000 && T.length < 1500 * 4; n++) {
      const x = X0 + rand() * (NX-1) * CELL, z = Z0 + rand() * (NZ-1) * CELL, h = sample(x, z), k = Math.floor(h / LAYER);
      if (h < 2 || noise(x*.03+5, z*.03) < .42) continue;
      if ([[3.4,0],[-3.4,0],[0,3.4],[0,-3.4]].some(d => levelAt(x+d[0], z+d[1]) !== k)) continue;
      if (Math.hypot(x-BAKERY[0], z-BAKERY[1]) < 20 || nearest(ROAD, x, z, 3) < 13 || HOUSES.some(q => Math.hypot(x-q[0], z-q[1]) < 13)) continue;
      T.push(x, z, 9 + rand() * 8, k);
    }
    treeCount = T.length / 4;
    trees = solid(treeShape());
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(T), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(3, 1);

    const dash = (Q, onLand, wide) => { // [x, lift, z, layer | u, v]
      const v = [];
      for (let i = 0; i + 2 < Q.length; i += 4) {
        const [ax, az] = Q[i], [bx, bz] = Q[i+2], l = Math.hypot(bx-ax, bz-az), nx = -(bz-az)/l*wide, nz = (bx-ax)/l*wide;
        const k = onLand ? Math.max(0, levelAt((ax+bx)/2, (az+bz)/2)) : -1;
        for (const [x, z] of [[ax+nx,az+nz],[ax-nx,az-nz],[bx+nx,bz+nz],[bx+nx,bz+nz],[ax-nx,az-nz],[bx-nx,bz-nz]]) v.push(x, 0, z, k, 0, 0);
      }
      return mesh(new Float32Array(v), [4,2]);
    };
    dashes = { road: dash(ROAD, true, .95), lane: dash(LANE, false, .8) };
    wake = mesh(new Float32Array(60 * 6), [4,2], gl.DYNAMIC_DRAW);
    light = mesh(new Float32Array(6 * 6), [4,2], gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    ready = true;
  }

  function draw(p, time) {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2) * scale;
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const tall = w < h;

    const sail = smooth(.38, .9, p), drive = smooth(.1, .36, p);
    const [bx, bz, bh] = along(LANE, sail);
    const road = along(ROAD, drive);
    const toBoat = smooth(.32, .44, p), toDoor = smooth(.86, 1, p), intro = smooth(0, .16, p);
    let fx = mix(mix(470, road[0], intro), bx, toBoat), fz = mix(mix(960, road[1], intro), bz, toBoat);
    fx = mix(fx, 618, toDoor); fz = mix(fz, 384, toDoor);
    const [yawD, tiltD, dist, rise] = camera(p);
    const yaw = yawD * Math.PI / 180, tilt = clamp(tiltD, 6, 88) * Math.PI / 180, D = dist * (tall ? 1.3 : 1), up0 = clamp(rise);
    const F = [fx, 6 * up0, fz];
    const dir = [Math.sin(yaw)*Math.cos(tilt), -Math.sin(tilt), -Math.cos(yaw)*Math.cos(tilt)];
    const eye = [F[0]-dir[0]*D, F[1]-dir[1]*D, F[2]-dir[2]*D];
    // never fly through a hill
    let floor = 0;
    for (let a = 0; a < 8; a++) floor = Math.max(floor, sample(eye[0]+Math.cos(a*.785)*14, eye[2]+Math.sin(a*.785)*14));
    eye[1] = Math.max(eye[1], (floor + LAYER) * up0 + 20 * smooth(0, 10, floor));
    const l = Math.hypot(F[0]-eye[0], F[1]-eye[1], F[2]-eye[2]);
    const f = [(F[0]-eye[0])/l, (F[1]-eye[1])/l, (F[2]-eye[2])/l];
    const r = [Math.cos(yaw), 0, Math.sin(yaw)];
    const u = [r[1]*f[2]-r[2]*f[1], r[2]*f[0]-r[0]*f[2], r[0]*f[1]-r[1]*f[0]];
    const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
    const V = [r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -dot(r,eye),-dot(u,eye),dot(f,eye),1];
    const zoom = 1 / Math.tan(.34), n = 6, fr = 4500, shift = mix(tall ? .34 : .30, tall ? .34 : .36, intro);
    const Pm = [zoom*h/w*(tall ? 1.25 : 1),0,0,0, 0,zoom*(tall ? 1.25 : 1),0,0, 0,shift,(fr+n)/(n-fr),-1, 0,0,2*fr*n/(n-fr),0];
    const VP = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let q = 0; q < 4; q++) for (let k = 0; k < 4; k++) VP[c*4+q] += Pm[k*4+q] * V[c*4+k];
    const fade = [D * .9 + 190, D * 1.5 + 520];
    const lid = k => up0 * (k + .6) * LAYER + k * .15 + .12;

    gl.viewport(0, 0, cw, ch);
    gl.clearColor(.984, .984, .969, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true);
    const use = g => { gl.useProgram(g.p); gl.uniformMatrix4fv(g.u.uVP, false, VP); gl.uniform2f(g.u.uFocus, F[0], F[2]); gl.uniform2f(g.u.uFade, ...fade);
      gl.uniform1f(g.u.uRise, up0); gl.uniform1f(g.u.uTime, time); gl.uniform1i(g.u.uMap, 0); return g.u; };
    const go = m => { gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); };

    use(P.land); go(M.land);
    let U = use(P.solid);
    gl.uniform1f(U.uMany, 0);
    const put = (m, matrix) => { gl.uniformMatrix4fv(U.uModel, false, matrix); go(m); };
    const bob = Math.sin(time * 1.3) * .25;
    put(M.ferry, place(bx, bob * up0, bz, bh, Math.sin(time * .9) * .008));
    if (up0 > .02) {
      const g = lid(Math.max(0, levelAt(...BAKERY)));
      put(M.bakery, place(BAKERY[0], g, BAKERY[1], .35, 0, 1.25 * up0));
      put(M.dock, place(622, 0, 391, 2.2, 0, up0));
      HOUSES.forEach((q, i) => sample(...q) > 1 && put(M.house, place(q[0], lid(Math.max(0, levelAt(...q))), q[1], (i * 1.7) % 3.1, 0, (.75 + (i % 3) * .18) * up0)));
      // J pod, travelling together and coming up to breathe in turn
      [[0,0,1.15],[-13,8,.85],[-9,-10,.95],[-24,-2,.6],[-27,12,.8]].forEach(([back, side, size], i) => {
        const go = -.55 - time * .035, a = go - back * -.028, rad = 30 + side, beat = time * .85 - i * .9;
        const x = 492 + Math.cos(a) * rad, z = 545 + Math.sin(a) * rad * 1.25;
        put(M.orca, place(x, (-2.4 + Math.sin(beat) * 2.9) * size, z, a - Math.PI / 2, Math.cos(beat) * .42, size * 1.15 * up0));
      });
      // gulls riding along with the ferry
      gl.disable(gl.CULL_FACE);
      for (let i = 0; i < 6; i++) {
        const a = time * (.32 + i * .02) + i * 1.9, rad = 22 + i * 7, y = 30 + i * 5 + Math.sin(time * .7 + i) * 3, flap = Math.sin(time * 7 + i * 2) * .5 * (Math.sin(time * .5 + i) > -.2 ? 1 : .15);
        for (const d of [1, -1]) {
          const m = place(bx + Math.cos(a) * rad, y * up0, bz + Math.sin(a) * rad, a + Math.PI / 2, 0, 1.05);
          const c = Math.cos(flap), s = Math.sin(flap), ax = [m[8], m[9], m[10]];
          m[8] = ax[0]*c*d; m[9] = s * -1.05; m[10] = ax[2]*c*d;
          put(M.wing, m);
        }
      }
      gl.uniform1f(U.uMany, 1); gl.bindVertexArray(trees.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, trees.count, treeCount);
    }
    use(P.sea); go(M.sea);

    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    U = use(P.mark);
    const mark = (m, kind, col) => { gl.uniform1f(U.uKind, kind); gl.uniform4f(U.uCol, ...col); go(m); };
    mark(dashes.road, 0, [.07,.11,.133,.85]); mark(dashes.lane, 0, [.69,.125,.48,.85]);
    const strip = [], tail = Math.min(sail, .34), N = 9;
    const edge = i => { const g = i / N, [x, z, a] = along(LANE, sail - g * tail), wide = 5 + g * 24; return [x - Math.cos(a) * 18, z - Math.sin(a) * 18, -Math.sin(a) * wide, Math.cos(a) * wide, g]; };
    for (let i = 0; i < N; i++) {
      const a = edge(i), b = edge(i + 1);
      for (const [e, s] of [[a,1],[a,-1],[b,1],[b,1],[a,-1],[b,-1]]) strip.push(e[0]+e[2]*s, 0, e[1]+e[3]*s, -1, s, e[4]);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, wake.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(strip));
    gl.bindVertexArray(wake.vao); gl.uniform1f(U.uKind, 1); gl.uniform4f(U.uCol, 1, 1, 1, .95 * up0 * (1 - smooth(.93, 1, sail)) * smooth(0, .06, sail)); gl.drawArrays(gl.TRIANGLES, 0, N * 6);
    // the magenta light, as charts mark one: a beam over the roof
    const wide = 5.5, bx0 = r[0] * wide, bz0 = r[2] * wide, base = 10, k = Math.max(0, levelAt(...BAKERY)), beam = [];
    for (const [s, t] of [[1,0],[-1,0],[1,1],[1,1],[-1,0],[-1,1]]) beam.push(BAKERY[0]+bx0*s, base + t * 74, BAKERY[1]+bz0*s, k, s, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, light.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(beam));
    mark(light, 2, [.69,.125,.48,.6 * up0]);
    gl.depthMask(true); gl.bindVertexArray(null);

    for (const { el, at } of labels) {
      const [x, z, lift] = at, y = lid(0) + lift * up0;
      const c = [0,1,3].map(i => VP[i]*x + VP[4+i]*y + VP[8+i]*z + VP[12+i]);
      const seen = c[2] > 0 && Math.hypot(x - F[0], z - F[2]) < fade[0] * .95;
      el.style.opacity = seen ? 1 : 0;
      const half = el.offsetWidth / 2 + 8;
      if (seen) el.style.transform = 'translate(-50%,-100%) translate(' + clamp((c[0]/c[2]+1)/2*w, half, w - half).toFixed(1) + 'px,' + ((1-c[1]/c[2])/2*h).toFixed(1) + 'px)';
    }
  }

  /* ---------- Scrolling ---------- */
  const stage = canvas.parentElement;
  const progress = () => {
    const r = section.getBoundingClientRect(), s = stage.offsetHeight;
    return clamp((innerHeight - s - r.top) / (r.height - s));
  };
  const caption = p => steps.forEach((li, i) => li.classList.toggle('on', i === (p < .36 ? 0 : p < .86 ? 1 : 2)));
  let near = false, running = false, shown = 0, last = 0, slow = 0, frames = -30, before = 0;
  function frame(now) {
    if (!near) { running = false; return; }
    const dt = Math.min(.1, (now - last) / 1000 || .016); last = now;
    shown += (progress() - shown) * (1 - Math.exp(-dt * 6)); // a little weight to the camera
    caption(shown);
    draw(shown, now / 1000);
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
      if (still) { const once = () => draw(.955, 4); once(); addEventListener('resize', once); }
      start();
    }).catch(err => { console.error(err); section.classList.add('no-3d'); });
  }, { rootMargin: '250% 0px' }).observe(section);
  new IntersectionObserver(e => { near = e[0].isIntersecting; start(); }).observe(stage);
  canvas.addEventListener('webglcontextlost', () => { near = false; section.classList.add('no-3d'); });
})();
