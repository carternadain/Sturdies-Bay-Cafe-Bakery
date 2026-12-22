/* The crossing: a real-time 3D version of the chart at the top of the page.
   It opens as a glowing night chart. The islands rise out of it as stacked contour
   layers, a delivery van leaves Victoria and boards the ferry, the sun comes up on
   the way over, and the baking lands at Sturdies Bay in the morning.
   Plain WebGL2, no libraries. Everything is generated here: no image files.

   Units: map units, x = east, z = south, y = up. The ferry is about 48 long.
   Each frame: shadow map, reflection, the scene, then focus blur and glow. */
(function () {
  const section = document.getElementById('crossing');
  if (!section) return;
  const canvas = section.querySelector('canvas');
  const steps = [...section.querySelectorAll('li')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { section.classList.add('no-3d'); return; }
  if (still) section.classList.add('is-still');

  /* ---------- Map ---------- */
  const LAYER = 5;                 // thickness of one contour layer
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
    if (x > 325 && x < 440 && z > 790 && z < 1330 && h < 3.6 && (nearest(ROAD, x, z, 2) < 11 || Math.hypot(x-390, z-1275) < 36)) h = 3.6;
    if (x > 260 && x < 520 && z > 740 && h > 0) {
      const low = Math.min(nearest(ROAD, x, z, 4), Math.hypot(x-395, z-1275) - 40);
      h = Math.min(h, mix(4, 90, smooth(14, 120, low)));
    }
    const b = Math.hypot(x - BAKERY[0], z - BAKERY[1]);
    if (b < 95) { h = Math.min(h, mix(5, 60, smooth(20, 95, b))); if (b < 21) h = Math.max(h, 4); }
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

  // Solid shapes: x, y, z, normal, colour. A colour of 2 or more glows after dark.
  const INK = [.075,.115,.14], WHITE = [.97,.97,.95], PINK = [.69,.125,.48], GLASS = [.17,.27,.32], WOOD = [.52,.44,.33];
  const GLOW = [3, 2.80, 2.46], TAN = [.86,.79,.62], STONE = [.62,.62,.60], COPPER = [.36,.58,.50], SEA = [.20,.50,.62];
  function shape() {
    const v = []; let T = [0,0,0,1,0,1]; // x, y, z, cos, sin, scale
    const face = (pts, col) => {
      pts = pts.map(([x,y,z]) => [T[0] + (x*T[3] - z*T[4])*T[5], T[1] + y*T[5], T[2] + (x*T[4] + z*T[3])*T[5]]);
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
    const cone = (x, z, rad, y0, y1, col, n = 8, rad2 = 0) => { for (let i = 0; i < n; i++) {
      const a = i*2*Math.PI/n, b = (i+1)*2*Math.PI/n, p = (q, k, y) => [x+Math.cos(q)*k, y, z+Math.sin(q)*k], c = Array.isArray(col[0]) ? col[i % col.length] : col;
      face(rad2 ? [p(b,rad,y0), p(a,rad,y0), p(a,rad2,y1), p(b,rad2,y1)] : [p(b,rad,y0), p(a,rad,y0), [x,y1,z]], c); } };
    const at = (x = 0, y = 0, z = 0, turn = 0, size = 1) => { T = [x, y, z, Math.cos(turn), Math.sin(turn), size]; };
    return { v, face, prism, box, cone, at, data: () => new Float32Array(v) };
  }
  function ferryShape() {
    const s = shape();
    const ring = (l, w) => [[-l,0],[-l*.93,-w*.45],[-l*.8,-w*.8],[-l*.55,-w],[l*.55,-w],[l*.8,-w*.8],[l*.93,-w*.45],[l,0],[l*.93,w*.45],[l*.8,w*.8],[l*.55,w],[-l*.55,w],[-l*.8,w*.8],[-l*.93,w*.45]];
    s.prism(ring(22.4, 5.7), -1.5, 3.2, INK, INK, 1.07);
    s.prism(ring(24.3, 6.4), 3.2, 4.0, PINK, WOOD);
    s.prism(ring(23.2, 6.1), 4.0, 8.0, WHITE, [.80,.84,.84]);
    for (const z of [-6.14, 6.14]) for (let x = -11.5; x <= 11.5; x += 2.3) s.box(x-.7, x+.7, 5.2, 6.7, z-.06, z+.06, GLOW);
    for (const d of [-1, 1]) s.box(d*23.1-.5, d*23.1+.5, 4.0, 7.2, -2.2, 2.2, GLASS);
    s.prism(ring(19, 5.3), 8.0, 11.2, WHITE, [.80,.84,.84]);
    for (const z of [-5.34, 5.34]) for (let x = -9.4; x <= 9.5; x += 1.88) s.box(x-.62, x+.62, 9.0, 10.3, z-.06, z+.06, GLOW);
    for (const z of [-6.05, 6.05]) { s.box(-14, 14, 9.0, 9.12, z-.05, z+.05, INK); for (let x = -14; x <= 14; x += 2.8) s.box(x-.07, x+.07, 8, 9.1, z-.05, z+.05, INK); }
    for (const d of [-1, 1]) {
      s.box(d*13-2.6, d*13+2.6, 11.2, 13.9, -4.6, 4.6, WHITE, PINK);
      s.box(d*15.62-.06, d*15.62+.06, 12.2, 13.3, -4, 4, GLOW);
      for (const z of [-4.66, 4.66]) s.box(d*13-2, d*13+2, 12.2, 13.3, z-.05, z+.05, GLOW);
      s.box(d*13-.12, d*13+.12, 13.9, 18, -.12, .12, INK); s.box(d*13-.35, d*13+.35, 18, 18.6, -.35, .35, GLOW);
    }
    s.prism([[-3.6,-1.2],[-2.4,-1.9],[2.4,-1.9],[3.6,-1.2],[3.6,1.2],[2.4,1.9],[-2.4,1.9],[-3.6,1.2]], 11.2, 16.8, INK, INK, .88);
    s.prism([[-3.45,-1.2],[-2.35,-1.85],[2.35,-1.85],[3.45,-1.2],[3.45,1.2],[2.35,1.85],[-2.35,1.85],[-3.45,1.2]], 13.4, 14.9, PINK, PINK, .97);
    for (const z of [-4.2, 4.2]) for (const x of [-7, 7]) { s.box(x-2.2, x+2.2, 11.5, 12.4, z-.7, z+.7, PINK, WHITE); }
    return s.data();
  }
  function gable(s, l, w, h, r, wall, roof, lamp) {
    const e = .8;
    s.box(-l, l, -4, h, -w, w, wall, wall);
    s.face([[-l-e,h-.5,w+e],[l+e,h-.5,w+e],[l+e,r,0],[-l-e,r,0]], roof);
    s.face([[l+e,h-.5,-w-e],[-l-e,h-.5,-w-e],[-l-e,r,0],[l+e,r,0]], roof);
    s.face([[l,h,w],[l,h,-w],[l,r-.6,0]], wall); s.face([[-l,h,-w],[-l,h,w],[-l,r-.6,0]], wall);
    if (lamp) for (const d of [-1, 1]) for (const x of [-l*.5, l*.5]) s.box(x-.7, x+.7, h*.35, h*.72, d*w-.06, d*w+.06, GLOW);
  }
  // Victoria: a small harbour town, with its copper-domed legislature lit up in the dark
  function townShape(ground) {
    const s = shape();
    for (let i = 0; i < 260; i++) {
      const a = rand() * 6.28, d = 14 + Math.sqrt(rand()) * 44, x = 390 + Math.cos(a) * d, z = 1272 + Math.sin(a) * d;
      const u = rand(), t = rand(), q = rand();
      if (townSpots.some(p => Math.hypot(p[0]-x, p[1]-z) < 9.5) || nearest(ROAD, x, z, 1) < 8 || Math.hypot(x-388, z-1268) < 17) continue;
      if ([[5,0],[-5,0],[0,5],[0,-5]].some(o => levelAt(x+o[0], z+o[1]) !== 0 || sample(x+o[0], z+o[1]) < 1)) continue;
      townSpots.push([x, z]);
      s.at(x, ground, z, Math.round(u * 4) * .4 - .3, 1);
      if (t < .55) gable(s, 3.6, 2.8, 3.4 + q, 6 + q, [WHITE, TAN, [.72,.80,.80]][i % 3], [INK, PINK, GLASS, WOOD][i % 4], true);
      else {
        const h = 6 + q * 9; s.box(-3, 3, -3, h, -2.8, 2.8, [TAN, STONE, WHITE][i % 3], GLASS);
        for (let y = 1.4; y < h - 1; y += 2) for (const o of [-1.7, 0, 1.7]) { if (rand() < .3) continue;
          for (const d of [-1, 1]) { s.box(o-.45, o+.45, y, y+1, d*2.8-.06, d*2.8+.06, GLOW); s.box(d*3-.06, d*3+.06, y, y+1, o-.45, o+.45, GLOW); } }
      }
    }
    s.at(384, ground, 1266, -.15, 1.1);
    s.box(-13, 13, -3, 6, -3, 3, TAN, COPPER); s.box(-3.6, 3.6, 6, 10, -3.4, 3.4, TAN, COPPER);
    s.cone(0, 0, 3.1, 10, 12.4, TAN, 10, 2.9); s.cone(0, 0, 3.1, 12.4, 15, COPPER, 10, 2.1); s.cone(0, 0, 2.1, 15, 16.6, COPPER, 10, .6); s.cone(0, 0, .5, 16.6, 20, COPPER, 6);
    for (const x of [-11.5, 11.5]) { s.box(x-1.8, x+1.8, 6, 8.4, -2, 2, TAN); s.cone(x, 0, 1.8, 8.4, 11, COPPER, 8); }
    for (let x = -13; x <= 13; x += 1.3) for (const [y, z] of [[6,3.1],[3,3.1]]) s.box(x-.16, x+.16, y-.16, y+.16, z-.1, z+.16, GLOW);
    for (let i = 0; i < 10; i++) { const a = i*.628; s.box(Math.cos(a)*2.6-.17, Math.cos(a)*2.6+.17, 13.4, 13.8, Math.sin(a)*2.6-.17, Math.sin(a)*2.6+.17, GLOW); }
    s.box(-.25, .25, 20, 20.6, -.25, .25, GLOW);
    // street lamps up the road to the ferry
    for (let i = 3; i < 99; i += 4) { const [x, z] = ROAD[i], a = Math.atan2(ROAD[i+1][1]-z, ROAD[i+1][0]-x), d = i % 8 < 4 ? 1 : -1;
      s.at(x - Math.sin(a) * 5 * d, ground, z + Math.cos(a) * 5 * d, a, 1); s.box(-.13, .13, -1, 5, -.13, .13, INK); s.box(-.42, .42, 5, 5.7, -.42, .42, GLOW); }
    return s.data();
  }
  const townSpots = [];
  const ORCA = [[-6.6,.3],[-7.6,1.5],[-6.9,.2],[-7.7,-1],[-5.6,-.3],[-2,-1.2],[2,-1.4],[2.4,-2.6],[3.4,-1.3],[5.2,-.8],[6.2,0],[5.4,.8],[3,1.4],[.9,1.6],[-.6,3.7],[-1,1.4],[-3.6,.8]];
  function bakeryShape() {
    const s = shape(), l = 7, w = 5, h = 6;
    gable(s, l, w, h, 10.6, WHITE, PINK, false);
    for (const [a, b] of [[-5.6,-3.2],[-2.8,-.4]]) { s.box(a, b, 1.5, 4.2, w, w+.12, GLOW); s.box(a-.2, b+.2, 1.2, 1.5, w, w+.35, INK); }
    s.box(1.2, 3.2, 0, 4.3, w, w+.14, INK); s.box(1.5, 2.9, 2, 3.9, w+.1, w+.2, GLOW); s.box(4, 6.2, 1.5, 4.2, w, w+.12, GLOW);
    for (let i = 0; i < 12; i++) { const x = -6.2 + i * 1.04; s.face([[x,4.3,w+2.5],[x+1.04,4.3,w+2.5],[x+1.04,5.4,w],[x,5.4,w]], i % 2 ? WHITE : PINK); }
    s.box(-7.6, 7.6, -1, .35, w, w+6.5, WOOD, [.78,.70,.56]);
    for (const x of [-4.6, 5.4]) { const z = w + 4; s.cone(x, z, .12, .3, 4.6, INK, 6, .1); s.cone(x, z, 2.3, 3.6, 4.9, [PINK, WHITE], 8); s.cone(x, z, 1, 1.3, 1.5, WHITE, 8, .01); s.cone(x, z, .14, .3, 1.4, INK, 6, .14); }
    s.box(3.4, 5, 7, 12.6, -2.8, -1.2, STONE, INK);
    // the J pod wall: our own simple orcas, not a copy of the real mural
    const X = -l - .08, wall = (P, col, d) => s.face(P.map(([a, b]) => [X - d, b, a]), col);
    wall([[-4.5,.6],[4.5,.6],[4.5,5.7],[0,9.2],[-4.5,5.7]], SEA, 0);
    wall([[-4.5,.6],[4.5,.6],[4.5,1.5],[1.5,1.9],[-1.5,1.4],[-4.5,1.9]], [.12,.34,.46], .03);
    for (const [cx, cy, k, d] of [[.4,5.2,.40,1],[-1.6,3.2,.30,1],[2.4,3.1,.24,1]]) {
      const pt = ([a, b]) => [cx + a*k*d, cy + b*k];
      for (const [A, B] of [[0,5],[5,9],[9,13],[13,16]]) { const part = [[0,0], ...ORCA.slice(A, B+1)]; wall(part.map(pt), INK, .06); }
      wall([ORCA[16], ORCA[0], [0,0]].map(pt), INK, .06);
      wall([[3.4,.35],[4.6,.3],[4.7,.8],[3.6,.95]].map(pt), WHITE, .09); wall([[-1.5,-.95],[2,-1.2],[4.8,-.7],[2,-.55]].map(pt), WHITE, .09);
    }
    return s.data();
  }
  function vanShape() {
    const s = shape();
    s.box(-4, 1.7, .7, 4.4, -1.7, 1.7, WHITE, WHITE); s.box(1.7, 4, .7, 2.3, -1.65, 1.65, WHITE, WHITE);
    s.prism([[1.7,-1.55],[3.2,-1.55],[3.2,1.55],[1.7,1.55]], 2.3, 3.9, GLASS, WHITE, .97);
    for (const z of [-1.74, 1.74]) s.box(-4, 4, 1.5, 2.2, z-.03, z+.03, PINK);
    for (const x of [-2.5, 2.5]) for (const z of [-1.6, 1.6]) s.box(x-.7, x+.7, 0, 1.4, z-.25, z+.25, INK);
    for (const z of [-1.1, 1.1]) { s.box(3.98, 4.1, 1.1, 1.8, z-.36, z+.36, GLOW); s.box(-4.1, -3.98, 1.1, 1.7, z-.3, z+.3, [2.95,2.2,2.2]); }
    return s.data();
  }
  function treeShape() {
    const s = shape(), g = [.16,.30,.25];
    s.cone(0, 0, .05, 0, .2, WOOD, 5, .05);
    s.cone(0, 0, .30, .12, .55, g, 7); s.cone(0, 0, .235, .36, .78, g, 7); s.cone(0, 0, .16, .60, 1, g, 7);
    return s.data();
  }
  function orcaShape() {
    const s = shape();
    // body: a smooth profile swept around, belly white, with eye patch and saddle
    const R = [[-8,.15],[-7,.38],[-5.5,.8],[-3.5,1.45],[-1.2,1.95],[1.2,2.05],[3.4,1.8],[5,1.35],[6.2,.75],[6.8,.15]], N = 16;
    const at = (i, j) => { const [x, k] = R[i], b = j * 2 * Math.PI / N; return [x, Math.cos(b) * k * .98, Math.sin(b) * k * .92]; };
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < N; j++) {
      const up = Math.cos((j + .5) * 2 * Math.PI / N), x = (R[i][0] + R[i+1][0]) / 2;
      const white = up < -.55 && x > -4 || up < -.1 && x > 3 && x < 6.5 || up < 0 && up > -.6 && x < -1 && x > -3;
      s.face([at(i,j), at(i+1,j), at(i+1,j+1), at(i,j+1)], white ? WHITE : up > .5 && x < -.5 && x > -2.6 ? [.42,.47,.49] : INK);
    }
    for (const d of [-1, 1]) {
      const eye = [[3.6,.62],[4.9,.5],[5,.95],[4.4,1.12],[3.7,1]].map(([x, y]) => [x, y, d * (Math.sqrt(Math.max(.1, 1 - (y/1.6)**2)) * (x > 4.6 ? 1.38 : 1.62) + .02)]);
      s.face(d > 0 ? eye : eye.reverse(), WHITE);
      const pec = [[3,-.9,d*1.4],[1.4,-1,d*1.5],[.4,-2,d*3.8],[1.4,-1.9,d*4.2],[2.7,-1.4,d*3]]; s.face(pec, INK); s.face(pec.slice().reverse(), INK);
      const fluke = [[-7,.1,0],[-7.8,.2,d*1.4],[-9.3,.3,d*3],[-8.9,.2,d*1.2],[-8.6,.1,0]]; s.face(fluke, INK); s.face(fluke.slice().reverse(), INK);
      const fin = [[1.4,1.8,d*.2],[.5,3.6,d*.12],[-.5,5.6,0],[-1.1,5.5,0],[-.9,3.4,d*.12],[-1.3,1.8,d*.2]]; s.face(d > 0 ? fin : fin.reverse(), INK);
    }
    return s.data();
  }

  /* ---------- Shaders ---------- */
  const COMMON = `#version 300 es
    precision highp float; precision highp sampler2DShadow;
    uniform mat4 uVP, uLight; uniform vec2 uFocus, uFade; uniform vec3 uEye, uSun, uSunCol, uAmb, uZen, uHor;
    uniform float uRise, uTime, uNight, uReveal, uMirror;
    uniform sampler2D uMap; uniform sampler2DShadow uShadow;
    const float S = ${LAYER.toFixed(2)};
    const vec3 INK = vec3(.07,.11,.133), BUFF = vec3(.93,.875,.69);
    float land(vec2 p) { return texture(uMap, (p - vec2(${X0-CELL/2},${Z0-CELL/2})) / vec2(${NX*CELL},${NZ*CELL})).r; }
    float lid(float k) { return uRise * (k + .6) * S + k * .15 + .12; }
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    vec3 sky(vec3 d) {
      float s = max(dot(d, uSun), 0.);
      return mix(uHor, uZen, 1. - exp(-max(d.y, 0.) * 5.)) + uSunCol * (pow(s, 7.) * .20 + pow(s, 60.) * .30);
    }
    // distance melts into whatever the sky is doing in that direction
    vec3 haze(vec3 c, vec3 w) {
      vec3 d = normalize(w - uEye); d.y = max(d.y, 0.) * .5; d = normalize(d + vec3(0,1e-4,0));
      return mix(c, mix(INK, sky(d), uRise), smoothstep(uFade.x, uFade.y, distance(w.xz, uFocus)));
    }
    float sunlit(vec3 w) {
      vec3 q = (uLight * vec4(w, 1)).xyz * .5 + .5;
      if (any(lessThan(q, vec3(0))) || any(greaterThan(q, vec3(1)))) return 1.;
      float s = 0.;
      for (int i = 0; i < 4; i++) s += texture(uShadow, vec3(q.xy + (vec2(i & 1, i >> 1) - .5) * .0009, q.z - .0012));
      return s * .25;
    }
    vec3 light(vec3 w, vec3 N) { return uAmb * (.74 + .26 * N.y) + uSunCol * max(dot(N, uSun), 0.) * sunlit(w + N * .5); }
    float drawn(vec2 p) { return smoothstep(uReveal, uReveal - 140., distance(p, vec2(395, 1290))); }`;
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
      if (uMirror > .5 && w.y < 0.) discard;
      float t = clamp(k / 14., 0., 1.), glow = 0.;
      vec3 c = mix(BUFF, vec3(.74,.60,.38), t), chart = vec3(.115,.150,.150) + vec3(.13,.11,.055) * t;
      if (N.y > .5) {
        c = mix(c, vec3(.50,.55,.33), smoothstep(.25, .5, vnoise(w.xz * .035)) * .75 * smoothstep(.5, 2.5, k)); // moss
        c *= .95 + .1 * vnoise(w.xz * .8);
      } else {
        c *= mix(vec3(.90,.86,.82), vec3(.62,.56,.52), foot) * (.92 + .16 * vnoise(vec2((w.x + w.z) * .5, w.y * .9)));
        float turf = foot + (vnoise(vec2((w.x - w.z) * .22, k * 3.)) - .5) * .7; // grass hanging over each ledge
        c = mix(c, vec3(.42,.49,.28), (1. - smoothstep(.34, .42, turf)) * smoothstep(.5, 1.5, k));
      }
      c *= light(w, N);
      if (N.y > .5) {
        float h = land(w.xz), e = max(fwidth(h), 1e-4), near = smoothstep(uFade.y, uFade.x * .5, distance(w.xz, uFocus));
        bool shore = k < .5;
        float line = (1. - smoothstep(shore ? 1.2 : .5, shore ? 2.3 : 1.4, (h - k * S) / e)) * near;
        c = mix(c, INK * light(w, N), line * (shore ? .75 : .34));
        float on = line * drawn(w.xz);
        chart = mix(chart, BUFF, on * (shore ? 1. : .5)); glow = on * (shore ? .45 : .12) * (1. - uRise);
      }
      o = vec4(haze(mix(chart, c, uRise), w), uMirror > .5 ? 1. : glow);
    }`;
  const VS_SEA = COMMON + `
    layout(location=0) in vec2 a; out vec3 w;
    void main() { w = vec3(a.x, 0., a.y); gl_Position = uVP * vec4(w, 1); }`;
  const FS_SEA = COMMON + `
    in vec3 w; out vec4 o; uniform sampler2D uRefl; uniform vec2 uRes;
    float swell(vec2 p) {
      return vnoise(p * vec2(.10,.16) + uTime * vec2(.25,-.18)) * 1.1 + vnoise(p * vec2(.34,.46) - uTime * vec2(.30,.42)) * .42 + vnoise(p * 1.3 + uTime * vec2(.7,-.5)) * .10;
    }
    void main() {
      vec2 p = w.xz;
      float d = -land(p + vec2(sin(p.y * .09 + uTime * .8), cos(p.x * .08 + uTime * .7)) * 1.5), px = max(fwidth(d), 1e-4), away = distance(p, uFocus);
      float near = 1. - smoothstep(uFade.x * .5, uFade.y * .7, away);
      vec3 body = vec3(.58,.82,.80), chart = mix(vec3(.095,.170,.205), INK, smoothstep(8. - px, 8. + px, d));
      float line = 0.;
      for (int i = 0; i < 5; i++) {
        float at = 6. + float(i * i) * 3.2 + float(i) * 6.;
        body = mix(body, body * vec3(.70,.86,.905), smoothstep(at - px, at + px, d));
        line = max(line, 1. - smoothstep(.4, 1.3, abs(d - at) / px));
      }
      line *= near * (1. - smoothstep(1., 6., px));
      float on = line * drawn(p);
      chart = mix(chart, vec3(.45,.70,.78), on * .55);

      vec3 V = normalize(uEye - w);
      float e = .6, h0 = swell(p), calm = near * .8 + .08;
      vec3 N = normalize(vec3((h0 - swell(p + vec2(e, 0))) * .30 * calm, e, (h0 - swell(p + vec2(0, e))) * .30 * calm));
      vec3 R = reflect(-V, N); R.y = abs(R.y);
      float F = .05 + .80 * pow(1. - max(dot(N, V), 0.), 4.), sh = sunlit(w + vec3(0, .3, 0));
      vec3 lamp = uAmb + uSunCol * max(uSun.y, .22) * sh;
      vec3 c = mix(body * lamp, INK * lamp, line * .16);
      vec4 mirror = texture(uRefl, gl_FragCoord.xy / uRes + N.xz * vec2(.10, .16));
      c = mix(c, mix(sky(R), mirror.rgb, mirror.a), F);
      // sun on the water, whitecaps, and surf along the shore
      float s = max(dot(R, uSun), 0.), glint = smoothstep(.50, .84, vnoise(p * vec2(.55,.9) + uTime * .5)),
        spark = smoothstep(.18, .70, (pow(s, 160.) + pow(s, 26.) * .8) * glint) * sh * near;
      float surf = 1. - smoothstep(.5, 1.4, abs(d - 1.6 - sin(uTime * 1.1 + p.x * .06 + p.y * .05) * .9));
      float crest = vnoise(vec2(p.x * .10 + uTime * .22, p.y * .42 - uTime * .30)) * vnoise(p * .05 + 9. - uTime * .05);
      c = mix(c, lamp * 1.02, max(surf * .8, smoothstep(.565, .60, crest) * smoothstep(3., 10., d) * .5) * near);
      c = mix(c, min(uSunCol * 1.25, vec3(1.,.93,.80)), spark * .85);
      o = vec4(haze(mix(chart, c, uRise), w), mix(on * .12, spark * .28, uRise));
    }`;
  const VS_SOLID = COMMON + `
    layout(location=0) in vec3 a; layout(location=1) in vec3 n; layout(location=2) in vec3 c; layout(location=3) in vec4 inst;
    uniform mat4 uModel; uniform float uMany; flat out vec4 col; flat out vec3 N; out vec3 w;
    void main() {
      float g = step(1.9, c.r); col = vec4(c - 2. * g, g); N = n;
      if (uMany > .5) {
        float r = fract(inst.x * .37), s = inst.z * smoothstep(0., 1., clamp(uRise * 2.2 - r * 1.2, 0., 1.));
        w = vec3(inst.x, lid(inst.w), inst.y) + a * s * vec3(1.05 + r * .3, 1, 1.05 + r * .3);
        w.x += sin(uTime * 1.3 + inst.x * .1 + inst.y * .07) * a.y * a.y * .35;
        col.rgb *= mix(vec3(.72,.86,.92), vec3(1.35,1.18,.86), fract(inst.y * .73));
      } else { w = (uModel * vec4(a, 1)).xyz; N = normalize(mat3(uModel) * n); }
      gl_Position = uVP * vec4(w, 1);
    }`;
  const FS_SOLID = COMMON + `
    flat in vec4 col; flat in vec3 N; in vec3 w; out vec4 o;
    void main() {
      if (uMirror > .5 && w.y < 0.) discard;
      vec3 lit = (col.a > .5 ? mix(vec3(.20,.31,.36), col.rgb, .25 * uNight) : col.rgb) * light(w, N);
      o = vec4(haze(mix(lit, col.rgb, col.a * uNight), w), col.a * uNight * (1. - smoothstep(uFade.x, uFade.y, distance(w.xz, uFocus))));
      if (uMirror > .5) o.a = 1.;
    }`;
  const FS_NONE = `#version 300 es
    precision lowp float; void main() {}`;
  // flat marks: dashed routes, wake, beam, spray, steam, headlights
  const VS_MARK = COMMON + `
    layout(location=0) in vec4 a; layout(location=1) in vec2 b; out vec2 q; out vec3 w;
    void main() { w = vec3(a.x, (a.w < 0. ? 0. : lid(a.w)) + .35 + a.y, a.z); q = b; gl_Position = uVP * vec4(w, 1); }`;
  const FS_MARK = COMMON + `
    in vec2 q; in vec3 w; uniform float uKind; uniform vec4 uCol; out vec4 o;
    void main() {
      vec4 c = uCol;
      if (uKind < .5) c.a *= mix(drawn(w.xz), 1., uRise);
      else if (uKind < 1.5) { // wake: q.x across (-1..1), q.y age (0..1)
        float e = abs(q.x), n = vnoise(w.xz * .55 + uTime * .3);
        float arms = smoothstep(.62, .84, e) * (1. - smoothstep(.90, 1., e)), wash = 1. - smoothstep(.05, .42, e + (n - .5) * .3);
        c.a *= pow(1. - q.y, 1.4) * max(arms * (.55 + .6 * n), wash * smoothstep(.25, .6, n + (1. - q.y) * .35));
      } else if (uKind < 2.5) c.a *= (1. - q.y) * (1. - q.x * q.x) * (.8 + .2 * sin(uTime * 2.2)); // beam
      else if (uKind < 3.5) c.a *= 1. - smoothstep(.2, 1., length(q)); // soft puff
      else c.a *= (1. - q.y) * (1. - q.y) * (1. - q.x * q.x); // headlights
      c.a *= 1. - smoothstep(uFade.x, uFade.y, distance(w.xz, uFocus));
      o = c;
    }`;
  const VS_FULL = `#version 300 es
    out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(uv * 2. - 1., 0, 1); }`;
  const FS_SKY = COMMON + `
    in vec2 uv; out vec4 o; uniform vec3 uRight, uUp, uFwd; uniform vec3 uLens;
    void main() {
      vec2 n = uv * 2. - 1.;
      vec3 d = normalize(uFwd + uRight * n.x * uLens.x + uUp * (n.y + uLens.z) * uLens.y);
      float az = atan(d.x, -d.z), day = 1. - uNight; vec3 c = sky(d);
      // stars, then long thin clouds that catch the sunrise
      vec2 g = vec2(az * 46., d.y * 52.), cell = floor(g), f = fract(g) - .5;
      float r = hash(cell); vec2 off = vec2(hash(cell + 7.), hash(cell + 13.)) * .6 - .3;
      c += vec3(.8,.9,1.) * step(.86, r) * (1. - smoothstep(.03, .10, length(f - off))) * (.55 + .45 * sin(uTime * 2. + r * 90.)) * uNight * smoothstep(.02, .2, d.y);
      float cl = vnoise(vec2(az * 3.2 + uTime * .008, d.y * 26.)) * .6 + vnoise(vec2(az * 9. - uTime * .01, d.y * 58.)) * .4;
      c = mix(c, uHor * .55 + uSunCol * .55 + .10 * day, smoothstep(.52, .78, cl) * smoothstep(.02, .08, d.y) * (1. - smoothstep(.22, .5, d.y)) * .55 * day);
      // the sun itself
      float s = dot(d, uSun), disc = smoothstep(.99945, .99962, s) * step(.3, uSunCol.r);
      c = mix(c, min(c, vec3(1.,.86,.62)), smoothstep(.80, .97, s)); c = mix(c, vec3(1.,.93,.74), disc);
      // mainland mountains, with Mount Baker's snow cone
      float px = fwidth(d.y) * 1.2, far = .010 + .050 * vnoise(vec2(az * 7., 3.)) + .016 * vnoise(vec2(az * 23., 8.));
      float m = abs(az - 1.36), baker = .125 - m * .42 - .012 * vnoise(vec2(az * 40., 1.)) - .02 * smoothstep(.03, 0., m), hi = max(far, baker);
      vec3 rock = mix(uHor, uZen, .42) * mix(.72, .90, day), snow = mix(rock, uHor * .4 + uSunCol * .5 + uAmb * .4, .75);
      vec3 hill = mix(rock, snow, smoothstep(.052, .060, d.y + .014 * vnoise(vec2(az * 60., d.y * 90.))));
      hill = mix(uHor, hill, smoothstep(-.005, .05, d.y));
      float onHill = 1. - smoothstep(hi - px, hi + px, d.y);
      o = vec4(mix(c, hill, onHill), disc * (1. - onHill) * .4);
      o.rgb = mix(INK, o.rgb, uRise);
    }`;
  // finish: small glow buffer, then focus blur (sharp around the ferry, like a photo of a model)
  const FS_GLOW = `#version 300 es
    precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uFirst;
    void main() {
      vec3 c = vec3(0); float t = 0.;
      for (int i = -4; i <= 4; i++) { vec4 s = texture(uTex, uv + uStep * float(i)); float k = exp(-float(i * i) * .13); c += s.rgb * (uFirst > .5 ? s.a : 1.) * k; t += k; }
      o = vec4(c / t, 1);
    }`;
  const FS_FINISH = `#version 300 es
    precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uTex, uGlow; uniform vec2 uPx; uniform vec3 uLens2; uniform float uBloom;
    void main() {
      float off = uv.y - uLens2.x, k = smoothstep(uLens2.y, uLens2.y + .40, abs(off)) * uLens2.z;
      vec3 c = texture(uTex, uv).rgb;
      if (k > .02) {
        float t = 1.;
        for (int i = 1; i < 20; i++) { float a = float(i) * 2.39996, q = sqrt(float(i) / 20.) * k; c += texture(uTex, uv + vec2(cos(a), sin(a)) * q * uPx).rgb; t += 1.; }
        c /= t;
      }
      c += texture(uGlow, uv).rgb * uBloom;
      vec2 v = uv - .5; c *= 1. - dot(v, v) * .22;
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - .5) / 200.;
      o = vec4(c, 1);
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
    [.06,  -4, 80, 760, .06],
    [.16,  16, 27, 205, 1],
    [.30, -14, 19, 150, 1],
    [.42,  14, 13, 165, 1],
    [.55,  54,  8, 150, 1],
    [.68,  40, 11, 158, 1],
    [.80,  66, 13, 150, 1],
    [.91,  58, 15, 132, 1],
    [1,    50, 17, 122, 1]
  ];
  // Time of day: [scroll, sun compass°, sun height°, sunlight, ambient, sky overhead, sky at horizon, lamps on]
  const DAY = [
    [0,   205, 48, [.13,.19,.27], [.17,.25,.34], [.030,.060,.090], [.085,.170,.235], 1],
    [.30, 205, 40, [.13,.18,.26], [.20,.27,.37], [.045,.085,.135], [.240,.270,.340], 1],
    [.42,  66,  4, [.40,.20,.14], [.33,.36,.46], [.120,.200,.300], [.800,.480,.380], 1],
    [.55,  68,  5.5, [1.05,.56,.28], [.44,.45,.54], [.260,.420,.550], [1.00,.690,.450], .55],
    [.70,  80, 16, [1.02,.72,.44], [.50,.54,.61], [.430,.650,.760], [1.00,.860,.680], 0],
    [1,   148, 36, [.78,.68,.52], [.58,.63,.67], [.600,.810,.880], [.960,.945,.880], 0]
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
  function daylight(p) {
    let i = 1; while (i < DAY.length - 1 && DAY[i][0] < p) i++;
    const a = DAY[i-1], b = DAY[i], t = smooth(a[0], b[0], p);
    return a.map((v, c) => Array.isArray(v) ? v.map((q, n) => mix(q, b[c][n], t)) : mix(v, b[c], t));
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
  let P, M, trees, treeCount, dashes, wake, spare, shadow, T = null, scale = 1, ready = false;
  const small = Math.min(innerWidth, innerHeight) < 700, SHADOW = small ? 1536 : 2048;
  const labels = [...section.querySelectorAll('[data-at]')].map(el => ({ el, at: el.dataset.at.split(',').map(Number) }));
  const texture = (w, h, fmt, type, inner, filter) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const target = (w, h, depth) => {
    const tex = texture(w, h, gl.RGBA, gl.UNSIGNED_BYTE, gl.RGBA8, gl.LINEAR), fb = gl.createFramebuffer(); let rb = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
    return { tex, fb, rb, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); if (rb) gl.deleteRenderbuffer(rb); } };
  };
  function resize(w, h) {
    if (T) { T.sharp.free(); T.mirror.free(); T.glow.forEach(g => g.free()); gl.deleteFramebuffer(T.fb); T.rbs.forEach(b => gl.deleteRenderbuffer(b)); }
    canvas.width = w; canvas.height = h;
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const rbs = [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([f, slot]) => {
      const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, b); return b; });
    const half = n => Math.max(1, n >> 1), q = n => Math.max(1, n >> 2);
    T = { w, h, fb, rbs, sharp: target(w, h), mirror: target(half(w), half(h), true), glow: [target(q(w), q(h)), target(q(w), q(h))] };
  }

  async function setup() {
    const terrain = await buildTerrain();
    const pause = () => new Promise(r => setTimeout(r));
    P = {};
    for (const [name, vs, fs] of [['land', VS_LAND, FS_LAND], ['sea', VS_SEA, FS_SEA], ['solid', VS_SOLID, FS_SOLID], ['mark', VS_MARK, FS_MARK], ['landDepth', VS_LAND, FS_NONE], ['solidDepth', VS_SOLID, FS_NONE], ['sky', VS_FULL, FS_SKY], ['glow', VS_FULL, FS_GLOW], ['finish', VS_FULL, FS_FINISH]]) { P[name] = program(vs, fs); await pause(); }
    const map = texture(NX, NZ, gl.RED, gl.FLOAT, gl.R16F, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, NX, NZ, 0, gl.RED, gl.FLOAT, H);
    const depth = texture(SHADOW, SHADOW, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.DEPTH_COMPONENT24, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    shadow = { fb, depth, map };
    const solid = d => mesh(d, [3,3,3]);
    M = {
      land: mesh(terrain, [4,2]),
      sea: mesh(new Float32Array([-2600,-2600, 3600,-2600, 3600,4200, -2600,-2600, 3600,4200, -2600,4200]), [2]),
      ferry: solid(ferryShape()), bakery: solid(bakeryShape()), town: solid(townShape(.6 * LAYER + .12)), van: solid(vanShape()), orca: solid(orcaShape())
    };
    const s = shape(); s.box(-15, 9, -2, 2.6, -2.6, 2.6, WOOD, [.80,.74,.62]); for (const x of [-13,-7,-1,5]) for (const z of [-3,3]) { s.box(x-.5, x+.5, -3, 4.6, z-.5, z+.5, INK, INK); if (x === -13 || x === 5) { s.box(x-.12, x+.12, 4.6, 8, z-.12, z+.12, INK); s.box(x-.35, x+.35, 8, 8.6, z-.35, z+.35, GLOW); } }
    M.dock = solid(s.data());
    const b = shape(); for (const f of [[[0,0,.75],[0,0,-.75],[-.3,.5,-2.4],[.1,.5,-2.3]], [[.1,.5,-2.3],[-.3,.5,-2.4],[-1,.2,-4.6]]]) { b.face(f, WHITE); b.face(f.slice().reverse(), WHITE); } M.wing = solid(b.data());
    await pause();

    // Forest: rooted on a layer, clear of its edges, the road, town and bakery
    const F = [], most = small ? 2200 : 4200;
    sliceStart = performance.now();
    for (let n = 0; n < 60000 && F.length < most * 4; n++) {
      if (n % 400 === 0) await breathe();
      const x = X0 + rand() * (NX-1) * CELL, z = Z0 + rand() * (NZ-1) * CELL, h = sample(x, z), k = Math.floor(h / LAYER);
      if (h < 2 || noise(x*.03+5, z*.03) < .34 + rand() * .16) continue;
      if ([[2.4,0],[-2.4,0],[0,2.4],[0,-2.4]].some(d => levelAt(x+d[0], z+d[1]) !== k)) continue;
      if (Math.hypot(x-BAKERY[0], z-BAKERY[1]) < 25 || nearest(ROAD, x, z, 3) < 11 || Math.hypot(x-386, z-1274) < 34 || townSpots.some(q => Math.hypot(x-q[0], z-q[1]) < 7)) continue;
      F.push(x, z, 8 + rand() * rand() * 13, k);
    }
    treeCount = F.length / 4;
    trees = solid(treeShape());
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(F), gl.STATIC_DRAW);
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
    dashes = { road: dash(ROAD, true, .8), lane: dash(LANE, false, .8) };
    wake = mesh(new Float32Array(180 * 6), [4,2], gl.DYNAMIC_DRAW);
    spare = mesh(new Float32Array(600 * 6), [4,2], gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    ready = true;
  }

  const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const times = (A, B) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let q = 0; q < 4; q++) for (let k = 0; k < 4; k++) o[c*4+q] += A[k*4+q] * B[c*4+k]; return o; };
  const VAN_OFF = even(bezier([[657,396],[655,393],[652,390],[648,387],[645,384],[643,382],[640,381]], 20), 40);
  let leap = null; // the orca that breaches beside the ferry
  let skyNow = '';

  function draw(p, time, arrive = 1) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.8e6 / (w * h))) * scale;
    const cw = Math.max(2, Math.round(w * dpr)), ch = Math.max(2, Math.round(h * dpr));
    if (!T || T.w !== cw || T.h !== ch) resize(cw, ch);
    const tall = w < h;

    /* where everything is */
    const sail = smooth(.38, .9, p), drive = smooth(.15, .355, p);
    const [bx, bz, bh] = along(LANE, sail), road = along(ROAD, drive);
    const toBoat = smooth(.32, .44, p), toDoor = smooth(.82, .97, p), intro = smooth(0, .15, p);
    let fx = mix(mix(470, road[0], intro), bx, toBoat), fz = mix(mix(960, road[1], intro), bz, toBoat);
    fx = mix(fx, 638, toDoor); fz = mix(fz, 386, toDoor);
    const [yawD, tiltD, dist, rise] = curve(KEYS, p), up0 = clamp(rise);
    const [, sunAz, sunEl, sunCol, amb, zen, hor, night] = daylight(p);
    const rad = Math.PI / 180, yaw = (yawD - (tall ? toDoor * 14 : 0)) * rad + Math.sin(time * .15) * .012, tilt = clamp(tiltD + (tall ? toDoor * 7 : 0), 5, 88) * rad, D = dist * (tall ? 1.25 + toDoor * (.5 + clamp(.7 - w / h) * 1.5) : 1);
    const sun = [Math.sin(sunAz*rad)*Math.cos(sunEl*rad), Math.sin(sunEl*rad), -Math.cos(sunAz*rad)*Math.cos(sunEl*rad)];
    const F = [fx, 7 * up0, fz];
    const dir = [Math.sin(yaw)*Math.cos(tilt), -Math.sin(tilt), -Math.cos(yaw)*Math.cos(tilt)];
    const eye = [F[0]-dir[0]*D, F[1]-dir[1]*D, F[2]-dir[2]*D];
    // never fly through a hill
    let floor = 0;
    for (const s of [6, 16, 28]) for (let a = 0; a < 8; a++) floor = Math.max(floor, sample(eye[0]+Math.cos(a*.785)*s, eye[2]+Math.sin(a*.785)*s) - (s - 6) * .5);
    eye[1] = Math.max(eye[1], (floor + LAYER) * up0 + 20 * smooth(0, 10, floor));

    /* matrices */
    const f = unit([F[0]-eye[0], F[1]-eye[1], F[2]-eye[2]]), r = [Math.cos(yaw), 0, Math.sin(yaw)], u = cross(r, f);
    const V = [r[0],u[0],-f[0],0, r[1],u[1],-f[1],0, r[2],u[2],-f[2],0, -dot(r,eye),-dot(u,eye),dot(f,eye),1];
    const zoom = (tall ? 1.25 : 1) / Math.tan(.34), n = 5, fr = 4800, shift = mix(tall ? .34 : .30, tall ? .30 : .34, intro);
    const VP = times([zoom*h/w,0,0,0, 0,zoom,0,0, 0,shift,(fr+n)/(n-fr),-1, 0,0,2*fr*n/(n-fr),0], V);
    const VPm = times(VP, [1,0,0,0, 0,-1,0,0, 0,0,1,0, 0,0,0,1]);
    // sunlight's view, for shadows: kept from lying too flat, and moved in whole steps so edges don't crawl
    const L = unit([sun[0], Math.max(sun[1], .22), sun[2]]), lr = unit(cross([0,1,0], L)), lu = cross(L, lr);
    const reach = Math.ceil((Math.min(D, 420) * .95 + 130) / 40) * 40, texel = 2 * reach / SHADOW;
    const cx = Math.round(dot(lr, F) / texel) * texel, cy = Math.round(dot(lu, F) / texel) * texel, cz = dot(L, F);
    const LV = new Float32Array([lr[0]/reach,lu[0]/reach,-L[0]/900,0, lr[1]/reach,lu[1]/reach,-L[1]/900,0, lr[2]/reach,lu[2]/reach,-L[2]/900,0, -cx/reach,-cy/reach,cz/900,1]);
    const fade = [D * .8 + 260, D * 1.3 + 640];
    const ground = up0 * .6 * LAYER + .12, rm = up0;

    /* cast list: [mesh, matrix] */
    const cast = [];
    const bob = Math.sin(time * 1.3) * .25 * up0, roll = Math.sin(time * .9) * .008;
    if (up0 > .02) {
      cast.push([M.ferry, place(bx, bob, bz, bh, roll, rm)]);
      cast.push([M.town, [1,0,0,0, 0,up0,0,0, 0,0,1,0, 0,0,0,1]]);
      cast.push([M.bakery, place(BAKERY[0], ground, BAKERY[1], -.12, 0, 1.45 * rm)]);
      cast.push([M.dock, place(650, 0, 388, .75, 0, rm)], [M.dock, place(371, 0, 777, 1.75, 0, rm)]);
      // the van: up the road, aboard, and off again at the bakery
      const board = smooth(.345, .385, p), off = smooth(.915, .985, p);
      if (p < .39) cast.push([M.van, place(mix(road[0], bx, board), ground + board * 1.2 * up0, mix(road[1], bz, board), road[2] + mix(0, .1, board), 0, 1.15 * rm)]);
      else if (off > .01) { const v = along(VAN_OFF, off); cast.push([M.van, place(v[0], ground + (1 - off) * .8, v[1], v[2], 0, 1.05 * rm)]); }
      // J pod, travelling together and coming up to breathe in turn
      [[0,0,1.15],[-13,8,.85],[-9,-10,.95],[-24,-2,.6],[-27,12,.8]].forEach(([back, side, size], i) => {
        const a = -.55 - time * .035 + back * .028, ra = 30 + side, beat = time * .85 - i * .9;
        cast.push([M.orca, place(492 + Math.cos(a) * ra, (-2.6 + Math.sin(beat) * 2.7) * size, 545 + Math.sin(a) * ra * 1.25, a - Math.PI / 2, Math.cos(beat) * .36, size * rm)]);
      });
      for (let i = 0; i < 7; i++) { // gulls riding along with the ferry
        const a = time * (.30 + i * .02) + i * 1.9, ra = 20 + i * 6, y = 24 + i * 5 + Math.sin(time * .7 + i) * 3, flap = .1 + Math.sin(time * 7 + i * 2) * .45 * (Math.sin(time * .5 + i) > -.2 ? 1 : .15);
        for (const d of [1, -1]) {
          const m = place(bx + Math.cos(a) * ra, y * up0, bz + Math.sin(a) * ra, a + Math.PI / 2, 0, 1.1), c = Math.cos(flap), s = Math.sin(flap), ax = m[8], az = m[10];
          m[8] = ax * c * d; m[9] = -s * 1.1; m[10] = az * c * d; cast.push([M.wing, m]);
        }
      }
    }
    // the breach: starts when the camera gets there, then again every few seconds
    const inRange = p > .47 && p < .74; let hop = -1;
    if (!inRange) leap = null;
    else {
      if (!leap || time - leap.t > 7.5) leap = { t: time + (leap ? 0 : .35) };
      const side = tall ? 0 : -27, back = tall ? 60 : 40;
      leap.x = bx + r[0] * side - f[0] * back; leap.z = bz + r[2] * side - f[2] * back; leap.r = r;
      hop = (time - leap.t) / 2.3;
      if (hop > 0 && hop < 1) {
        const go = (hop - .5) * (tall ? 24 : 34), y = -7 + Math.sin(hop * Math.PI) * 24;
        const m = place(leap.x - r[0] * go, y, leap.z - r[2] * go, Math.atan2(-r[2], -r[0]), Math.cos(hop * Math.PI) * 1.05, 1.35);
        const tw = .35 + Math.sin(hop * 3) * .55, c = Math.cos(tw), s = Math.sin(tw); // a lazy roll in the air
        for (let i = 0; i < 3; i++) { const a = m[4+i], b = m[8+i]; m[4+i] = a*c + b*s; m[8+i] = b*c - a*s; }
        cast.push([M.orca, m]);
      }
    }

    /* passes */
    const tex = (unitNo, t) => { gl.activeTexture(gl.TEXTURE0 + unitNo); gl.bindTexture(gl.TEXTURE_2D, t); };
    const use = (g, matrix, mirror) => {
      const q = g.u; gl.useProgram(g.p);
      gl.uniformMatrix4fv(q.uVP || null, false, matrix); gl.uniformMatrix4fv(q.uLight || null, false, LV);
      gl.uniform2f(q.uFocus || null, F[0], F[2]); gl.uniform2f(q.uFade || null, ...fade);
      gl.uniform3f(q.uEye || null, eye[0], mirror ? -eye[1] : eye[1], eye[2]); gl.uniform3f(q.uSun || null, ...sun); gl.uniform3f(q.uSunCol || null, ...sunCol);
      gl.uniform3f(q.uAmb || null, ...amb); gl.uniform3f(q.uZen || null, ...zen); gl.uniform3f(q.uHor || null, ...hor);
      gl.uniform1f(q.uRise || null, up0); gl.uniform1f(q.uTime || null, time); gl.uniform1f(q.uNight || null, night); gl.uniform1f(q.uReveal || null, arrive * 1500);
      gl.uniform1f(q.uMirror || null, mirror ? 1 : 0); gl.uniform1i(q.uMap || null, 0); gl.uniform1i(q.uShadow || null, 1); gl.uniform1i(q.uRefl || null, 2);
      return q;
    };
    const go = m => { gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); };
    const scene = (landP, solidP, matrix, mirror) => {
      use(landP, matrix, mirror); go(M.land);
      const q = use(solidP, matrix, mirror); gl.uniform1f(q.uMany, 0);
      for (const [m, at] of cast) { gl.uniformMatrix4fv(q.uModel, false, at); go(m); }
      if (up0 > .02) { gl.uniform1f(q.uMany, 1); gl.bindVertexArray(trees.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, trees.count, treeCount); }
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    tex(0, shadow.map); tex(1, null); tex(2, null);

    if (up0 > .02) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fb); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); scene(P.landDepth, P.solidDepth, LV); gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    tex(1, shadow.depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.mirror.fb); gl.viewport(0, 0, T.mirror.w, T.mirror.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (up0 > .3 && tiltD < 50) { // alpha marks where something is reflected
      scene(P.land, P.solid, VPm, true);
    }
    tex(2, T.mirror.tex);

    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb); gl.viewport(0, 0, cw, ch); gl.clearColor(.07, .11, .133, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    let q = use(P.sky, VP); gl.uniform3f(q.uRight, ...r); gl.uniform3f(q.uUp, ...u); gl.uniform3f(q.uFwd, ...f); gl.uniform3f(q.uLens, w / h / zoom, 1 / zoom, shift);
    gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    scene(P.land, P.solid, VP);
    q = use(P.sea, VP); gl.uniform2f(q.uRes, cw, ch); go(M.sea);

    /* flat marks */
    gl.enable(gl.BLEND); gl.depthMask(false);
    const plain = () => gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE), glows = () => gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    q = use(P.mark, VP);
    const mark = (m, kind, col, count) => { gl.uniform1f(q.uKind, kind); gl.uniform4f(q.uCol, ...col); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, count || m.count); };
    const quads = (list, kind, col) => { if (!list.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, spare.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(list.flat())); mark(spare, kind, col, list.length); };
    const CORNERS = [[1,-1],[-1,-1],[1,1],[1,1],[-1,-1],[-1,1]];
    const puff = (x, y, z, s) => CORNERS.map(([a, b]) => [x + (r[0]*a + u[0]*b)*s, y + (u[1]*b)*s, z + (r[2]*a + u[2]*b)*s, -1, a, b]);
    if (night > .3) glows(); else plain();
    const ink = mix(.93, .07, up0 * (1 - night));
    mark(dashes.road, 0, [ink, ink * .94, ink * .8, mix(.75, .55, up0)]);
    mark(dashes.lane, 0, [mix(.69, .95, night), mix(.125, .28, night), mix(.48, .68, night), .9]);
    plain();
    const strip = [], tail = Math.min(sail, .30), N = 24;
    const edge = i => { const g = i / N, [x, z, a] = along(LANE, sail - g * tail), wide = 4 + g * 26; return [x - Math.cos(a) * 17, z - Math.sin(a) * 17, -Math.sin(a) * wide, Math.cos(a) * wide, g]; };
    for (let i = 0; i < N; i++) { const a = edge(i), b = edge(i + 1); for (const [e, s] of [[a,1],[a,-1],[b,1],[b,1],[a,-1],[b,-1]]) strip.push(e[0]+e[2]*s, 0, e[1]+e[3]*s, -1, s, e[4]); }
    const foam = amb.map((a, i) => Math.min(1, a + sunCol[i] * .4 + .08));
    gl.bindBuffer(gl.ARRAY_BUFFER, wake.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(strip));
    mark(wake, 1, [...foam, up0 * (1 - smooth(.93, 1, sail)) * smooth(0, .06, sail)], N * 6);
    if (up0 > .5) {
      // spray where the orca leaves the water and where it lands
      const drops = [];
      if (hop > 0 && hop < 1.5) for (const [at, dx] of [[.10, 14], [.86, -13]]) {
        const t = (hop - at) * 2.3; if (t < 0 || t > 1.5) continue;
        for (let i = 0; i < 80; i++) {
          const a = R[i*3] * 6.28, sp = 5 + R[i*3+1] * 12, vy = 9 + R[i*3+2] * 20, y = vy * t - 20 * t * t; if (y < -1) continue;
          drops.push(...puff(leap.x + leap.r[0]*dx + Math.cos(a)*sp*t, y, leap.z + leap.r[2]*dx + Math.sin(a)*sp*t, (.3 + R[i+200] * .8) * (1 - t * .45)));
        }
      }
      quads(drops, 3, [...foam, .95]);
      // steam from the chimney, headlights on the road
      const steam = [];
      for (let i = 0; i < 6; i++) { const t = (time * .16 + i / 6) % 1; steam.push(...puff(BAKERY[0] + 6 + t * 9, ground + 18.5 + t * 17, BAKERY[1] - 3 + Math.sin(t * 5 + i) * 1.5, 1.4 + t * 4)); }
      quads(steam, 3, [...foam, .30]);
      if (p < .37 && night > .1) { const c = Math.cos(road[2]), s = Math.sin(road[2]); glows();
        quads([[1,0],[-1,0],[1,1],[1,1],[-1,0],[-1,1]].map(([a, b]) => { const wd = (1.2 + b * 6) * a, ln = 5 + b * 26; return [road[0] + c*ln - s*wd, .1, road[1] + s*ln + c*wd, 0, a, b]; }), 4, [1, .84, .52, .55 * night]); }
      // the magenta light, as charts mark one: a beam over the roof
      glows();
      quads([[1,0],[-1,0],[1,1],[1,1],[-1,0],[-1,1]].map(([s, t]) => [BAKERY[0] + r[0]*5*s, 17 + t * 95, BAKERY[1] + r[2]*5*s, 0, s, t]), 2, [mix(.72,.95,night), mix(.13,.25,night), mix(.50,.68,night), mix(.34, .8, night) * (1 - toDoor * .5)]);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null);

    /* finish */
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.sharp.fb); gl.blitFramebuffer(0, 0, cw, ch, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.useProgram(P.glow.p); gl.uniform1i(P.glow.u.uTex, 2);
    const [A, B] = T.glow; gl.viewport(0, 0, A.w, A.h);
    [[T.sharp, A, 1.2, 0, 1], [A, B, 0, 1.2, 0], [B, A, 3, 0, 0], [A, B, 0, 3, 0]].forEach(([from, to, x, y, first]) => {
      tex(2, from.tex); gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.uniform2f(P.glow.u.uStep, x / A.w, y / A.h); gl.uniform1f(P.glow.u.uFirst, first); gl.drawArrays(gl.TRIANGLES, 0, 3); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch); gl.useProgram(P.finish.p);
    tex(2, T.sharp.tex); tex(3, B.tex); q = P.finish.u; gl.uniform1i(q.uTex, 2); gl.uniform1i(q.uGlow, 3);
    const soft = ch * .011 * up0 * smooth(50, 25, tiltD); gl.uniform2f(q.uPx, soft / cw, soft / ch);
    gl.uniform3f(q.uLens2, .5 - shift * .5, tall ? .17 : .15, 1); gl.uniform1f(q.uBloom, mix(.55, 1.15, night)); gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* words: colour follows the sky behind them */
    const back = zen.map((z, i) => mix([.07,.11,.133][i], z, up0)), lum = back.map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    const key = back.map(v => Math.round(v * 255)).join(' '), dark = lum[0]*.2126 + lum[1]*.7152 + lum[2]*.0722 < .2;
    if (key !== skyNow) { skyNow = key; canvas.parentElement.style.setProperty('--sky', 'rgb(' + key + ')'); canvas.parentElement.classList.toggle('is-dark', dark); }
    const words = steps[0].parentElement.parentElement.offsetHeight; // a sign never covers the caption
    for (const { el, at } of labels) {
      const [x, z, lift] = at, y = ground + lift * up0, c = [0,1,3].map(i => VP[i]*x + VP[4+i]*y + VP[8+i]*z + VP[12+i]);
      const seen = c[2] > 0 && Math.abs(c[0] / c[2]) < 1 && (1 - c[1] / c[2]) / 2 * h - el.offsetHeight > words + 6 && Math.hypot(x - F[0], z - F[2]) < fade[0] * .8 && (up0 > .5 || el.dataset.at.startsWith('395'));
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
      if (still) { const once = () => draw(1, 4); once(); addEventListener('resize', once); }
      start();
    }).catch(err => { console.error(err); section.classList.add('no-3d'); });
  }, { rootMargin: '250% 0px' }).observe(section);
  new IntersectionObserver(e => { near = e[0].isIntersecting; start(); }).observe(stage);
  canvas.addEventListener('webglcontextlost', () => { near = false; section.classList.add('no-3d'); });
})();
