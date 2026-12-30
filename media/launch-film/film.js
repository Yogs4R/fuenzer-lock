/* Fuenzer Lock, launch film. One pure function of time: draw(t).
 * Every hash digit is a pin whose height is the digit itself (0 to 15).
 * The approved hash is the matching half. When both agree the road is flush;
 * when the code changes, the pins move and the money cannot cross. */
(() => {
  const VERT = document.documentElement.dataset.format === '9x16';
  const W = VERT ? 1080 : 1920, H = VERT ? 1920 : 1080;
  const END = 44.6;

  // deployments/testnet.json: strategyHonest and strategyEvil
  const OLD = '26a8e406167052139016b79f75eaed9be801574912d6e84f47cc4644fbfb11b6';
  const NEW = 'e9ef1b6508bddc4036ed45fe8c7b03b988c6c9e4b23e08130f1548b75cd1b17e';
  const val = (h, i) => parseInt(h[i], 16);
  const CHANGED = [...OLD].map((c, i) => c !== NEW[i]);
  const TOTAL = CHANGED.filter(Boolean).length; // 59

  const C = { bg: '#F7F8F8', panel: '#FFFFFF', ink: '#15181B', second: '#525A61', cell: '#E6E9EB',
    line: '#C9CED2', empty: '#D5D9DC', blue: '#1F3DFF', red: '#D92D20' };

  // ---------- maths ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const prog = (t, a, b) => clamp((t - a) / (b - a));
  const E = {
    lin: k => k,
    out: k => 1 - Math.pow(1 - k, 3),
    expo: k => k >= 1 ? 1 : 1 - Math.pow(2, -10 * k),
    in: k => k * k * k,
    io: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
    xio: k => k <= 0 ? 0 : k >= 1 ? 1 : k < .5 ? Math.pow(2, 20 * k - 10) / 2 : (2 - Math.pow(2, -20 * k + 10)) / 2,
    out5: k => 1 - Math.pow(1 - k, 5),
    sine: k => .5 - Math.cos(Math.PI * k) / 2,
  };
  const spring = (x, f = 3.2, d = 7) => x <= 0 ? 0 : 1 - Math.exp(-d * x) * Math.cos(2 * Math.PI * f * x);
  const hash01 = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // ---------- layout: s runs along the payment, w across it ----------
  const COLS = VERT ? 8 : 16, ROWS = 64 / COLS, G = VERT ? 1.6 : 1;
  const U = VERT ? .52 : .42, DEPTH = 15 * U;        // one hash digit step, and the whole pin
  const HALF = (VERT ? ROWS : COLS) * G / 2;         // half the road, along s
  const WIDE = (VERT ? COLS : ROWS) * G / 2;         // half the road, across
  const P3 = (s, w, y = 0) => VERT ? [w, y, -s] : [s, y, w];
  const cellSW = i => {
    const c = i % COLS, r = Math.floor(i / COLS);
    return VERT ? [((ROWS - 1) / 2 - r) * G, (c - (COLS - 1) / 2) * G] : [(c - (COLS - 1) / 2) * G, (r - (ROWS - 1) / 2) * G];
  };
  const B = 3, BH = 1.7, PITCH = 3.35, GAP = 1.1;    // a block of 10 XLM
  const YARD = 5 * PITCH + .5, YW = 3 * PITCH + .5;
  // In the tall frame a yard is 5 across and 3 along; in the wide one 5 along and 3 across.
  const YL = VERT ? YW : YARD, YX = VERT ? YARD : YW;
  const srcSlot = i => {
    const k = i < 10 ? i : i - 10;
    if (VERT) { const row = i < 5 ? 0 : i < 10 ? 1 : 2; return [-(HALF + GAP + .25 + PITCH * (row + .5)), ([0, -1, 1, -2, 2][k % 5]) * PITCH]; }
    const col = i < 10 ? Math.floor(k / 2) : k, row = i < 10 ? k % 2 : 2;
    return [-(HALF + GAP + .25 + PITCH * (col + .5)), (row - 1) * PITCH];
  };
  const dstSlot = i => {
    const k = i < 10 ? i : i - 10;
    if (VERT) { const row = i < 5 ? 2 : i < 10 ? 1 : 0; return [HALF + GAP + .25 + PITCH * (row + .5), ([0, -1, 1, -2, 2][k % 5]) * PITCH]; }
    const col = i < 10 ? 4 - Math.floor(k / 2) : 4 - k, row = i < 10 ? k % 2 : 2;
    return [HALF + GAP + .25 + PITCH * (col + .5), (row - 1) * PITCH];
  };

  // ---------- renderer ----------
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(C.bg);
  const camera = new THREE.PerspectiveCamera(20, W / H, 1, 2000); camera.rotation.order = 'YXZ';
  // Lit so that a surface facing up shows its exact brand colour.
  const AMB = .6;
  scene.add(new THREE.AmbientLight(0xffffff, Math.PI * AMB));
  const sun = new THREE.DirectionalLight(0xffffff, 1), SUN = new THREE.Vector3(-.55, 1, .5).normalize();
  sun.intensity = Math.PI * (1 - AMB) / SUN.y;
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04; sun.shadow.radius = 5;
  scene.add(sun, sun.target);

  const mat = (color, map) => new THREE.MeshLambertMaterial({ color: map ? 0xffffff : color, map: map || null });
  const texes = [];
  const tex = (w, h, paint) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    texes.push(() => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); paint(g, w, h); t.needsUpdate = true; });
    return t;
  };
  const MONO = '"Martian Mono"', SANS = '"Schibsted Grotesk"';
  const charTex = (ch, bg, fg) => tex(512, 512, (g, w) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, w); g.fillStyle = fg;
    g.font = `500 300px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(ch, w / 2, w / 2 + 108);
  });
  const HEX = [...'0123456789abcdef'];
  const face = (bg, fg) => Object.fromEntries(HEX.map(ch => [ch, mat(0, charTex(ch, bg, fg))]));
  const F = { light: face(C.cell, C.ink), red: face(C.red, '#fff'), blue: face(C.blue, '#fff') };
  const M = { cell: mat(C.cell), side: mat('#CBD0D4'), red: mat(C.red), blue: mat(C.blue), panel: mat(C.panel), ink: mat('#3B4249'), bg: mat(C.bg) };
  const money = fg => (g, w) => {
    g.fillStyle = fg; g.textAlign = 'center';
    g.font = `700 200px ${MONO}`; g.fillText('10', w / 2, w * .54);
    g.font = `600 74px ${MONO}`; g.fillText('XLM', w / 2, w * .76);
  };
  const stripes = (g, w) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); g.strokeStyle = C.red; g.lineWidth = 34;
    for (let x = -w; x < w * 2; x += 85.33) { g.beginPath(); g.moveTo(x, w + 20); g.lineTo(x + w + 40, -20); g.stroke(); }
  };
  const T = {
    held: mat(0, tex(512, 512, (g, w) => { g.fillStyle = C.ink; g.fillRect(0, 0, w, w); money('#fff')(g, w); })),
    stolen: mat(0, tex(512, 512, (g, w) => { stripes(g, w); g.lineWidth = 34; g.strokeRect(8, 8, w - 16, w - 16); })),
    kept: mat(0, tex(512, 512, (g, w) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); g.strokeStyle = C.blue; g.lineWidth = 44; g.strokeRect(0, 0, w, w); money(C.blue)(g, w); })),
  };
  const box = (w, h, d, m, cast = true) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.castShadow = cast; o.receiveShadow = true; return o; };
  const topped = (side, top) => [side, side, top, side, side, side];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), M.bg);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -DEPTH - .2; ground.receiveShadow = true; scene.add(ground);

  // ---------- a lane: your contract, the code, their contract ----------
  const label = (text, align) => {
    const t = tex(2048, 256, (g, w, h) => { g.fillStyle = C.ink; g.font = `700 150px ${SANS}`; g.textBaseline = 'middle'; g.textAlign = align; g.fillText(text, align === 'left' ? 6 : align === 'right' ? w - 6 : w / 2, h / 2); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; return m;
  };
  class Lane {
    constructor(locked, off) {
      this.locked = locked; this.root = new THREE.Group(); scene.add(this.root);
      this.root.position.set(...(VERT ? [off, 0, 0] : [0, 0, off]));
      for (const sg of [-1, 1]) {
        const y = box(...(VERT ? [YX, DEPTH, YL] : [YL, DEPTH, YX]), M.panel);
        y.position.set(...P3(sg * (HALF + GAP + YL / 2), 0, -DEPTH / 2)); this.root.add(y);
        // the apron the block rolls over, so there is no gap beside the road
        const a = box(...(VERT ? [WIDE * 2, .3, GAP] : [GAP, .3, WIDE * 2]), M.panel); a.position.set(...P3(sg * (HALF + GAP / 2), 0, -.15)); this.root.add(a);
        for (let i = 0; i < 15; i++) {
          const [s, w] = sg < 0 ? srcSlot(i) : dstSlot(i), e = B / 2, l = .07;
          for (const [dx, dz, sx, sz] of [[0, -e, B, l], [0, e, B, l], [-e, 0, l, B], [e, 0, l, B]]) {
            const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), this.slotMat ||= new THREE.MeshBasicMaterial({ color: C.empty }));
            p.rotation.x = -Math.PI / 2; const q = P3(s, w, .012); p.position.set(q[0] + dx, q[1], q[2] + dz); this.root.add(p);
          }
        }
      }
      if (!locked) { const u = box(...(VERT ? [WIDE * 2, DEPTH, HALF * 2] : [HALF * 2, DEPTH, WIDE * 2]), M.panel); u.position.y = -DEPTH / 2 - .24; this.root.add(u); }
      const sz = G * .94;
      this.tiles = [...OLD].map((ch, i) => {
        const [s, w] = cellSW(i), o = {};
        o.cap = box(sz, .2, sz, topped(M.cell, F.light[ch])); o.cap.position.set(...P3(s, w, -.1)); this.root.add(o.cap);
        if (locked) {
          o.pin = box(sz, 1, sz, M.side); o.pin.position.set(...P3(s, w)); this.root.add(o.pin);
          o.key = box(sz, 1, sz, topped(M.blue, F.blue[ch])); o.key.position.set(...P3(s, w)); this.root.add(o.key);
        }
        return o;
      });
      this.blocks = Array.from({ length: 15 }, () => { const b = box(B, BH, B, topped(M.ink, T.held)); this.root.add(b); return b; });
    }
  }
  const OFF = VERT ? 9.6 : 7.4;
  const plain = new Lane(false, -OFF), locked = new Lane(true, OFF);
  const lb = {};
  for (const [id, lane, text, s, w, al] of (VERT ? [
    ['pa', plain, 'Your contract', -(HALF + GAP + YL + 1.4), 0, 'center'], ['pb', plain, 'Their contract', HALF + GAP + YL + 1.4, 0, 'center'],
    ['la', locked, 'Your contract', -(HALF + GAP + YL + 1.4), 0, 'center'], ['lb', locked, 'Their contract', HALF + GAP + YL + 1.4, 0, 'center'],
  ] : [
    ['pa', plain, 'Your contract', -(HALF + GAP + YL) + 8, YX / 2 + 1.3, 'left'], ['pb', plain, 'Their contract', HALF + GAP + 8, YX / 2 + 1.3, 'left'],
    ['la', locked, 'Your contract', -(HALF + GAP + YL) + 8, YX / 2 + 1.3, 'left'], ['lb', locked, 'Their contract', HALF + GAP + 8, YX / 2 + 1.3, 'left'],
  ])) { const m = label(text, al); m.position.set(...P3(s, w, .02)); lane.root.add(m); lb[id] = m; }

  // ---------- the payment ----------
  const V0 = 14, EDGE = HALF + 1.7, CROSS = 2 * EDGE / V0;
  const herm = (d, T, v0, v1, k) => { const k2 = k * k, k3 = k2 * k; return (k3 - 2 * k2 + k) * v0 * T + (-2 * k3 + 3 * k2) * d + (k3 - k2) * v1 * T; };
  const legs = i => {
    const [s0, w0] = srcSlot(i), [s1, w1] = dstSlot(i);
    const d1 = -EDGE - s0, d3 = s1 - EDGE;
    return { s0, w0, s1, w1, d1, d3, t1: Math.max(.35, d1 / V0 * 1.6), t3: Math.max(.3, d3 / V0 * 1.7) };
  };
  // Position of block i when it reaches the road at time e.
  const snap = x => Math.ceil(x * 8 - .2) / 8;
  const travel = (i, e, u, gone) => {
    const L = legs(i); L.t3 = snap(e + CROSS + L.t3) - e - CROSS;   // land on a sixteenth
    if (u <= e - L.t1) return [L.s0, L.w0, 0];
    if (u < e) { const k = (u - e + L.t1) / L.t1; return [L.s0 + herm(L.d1, L.t1, 0, V0, k), lerp(L.w0, 0, E.sine(clamp(k * 1.05))), 1]; }
    const S = q => gone ? E.sine(prog(q, HALF - 3, HALF + 1)) : 0; // a stolen block swerves to the empty row
    if (u < e + CROSS) { const q = -EDGE + V0 * (u - e); return [q, VERT ? 0 : PITCH * S(q), 2]; }
    const x = u - e - CROSS;
    if (gone) { // out through the empty row, over the edge, and away
      const far = V0 * x + 14 * x * x, k = E.sine(clamp(x / .3));
      const [s, w, d] = VERT ? [EDGE + 1.31 * k, Math.max(0, far - 1.2) * k, far - 1.2 - YARD / 2 - 1.4] : [EDGE + far, PITCH, EDGE + far - (HALF + GAP + YL) - 1.4];
      return [s, w, 3, d > 0 ? -Math.pow(d, 1.6) * .8 : 0];
    }
    if (x < L.t3) { const k = x / L.t3; return [EDGE + herm(L.d3, L.t3, V0, 0, k), lerp(0, L.w1, E.sine(clamp(k * 1.25))), 3]; }
    return [L.s1, L.w1, 4];
  };
  const landing = (i, e) => snap(e + CROSS + legs(i).t3);
  const TURN = (EDGE - HALF * .55) / V0;               // from reaching the road to being taken

  // ---------- score of events, in film seconds (120 bpm: a beat is 0.5) ----------
  const A = {                                       // act one, the plain vault
    enter: i => i < 10 ? -1 + .25 * i : 10.75 - TURN + .25 * (i - 10),
    // the first six flips are the close-ups, one per cut
    feature: [0, 3, 21, 13, 48, 10], cuts: [6, 6.5, 7, 7.25, 7.5, 7.75], wave: [8, 9.5],
  };
  const flipAt = CHANGED.map(() => Infinity);
  A.feature.forEach((i, k) => { flipAt[i] = A.cuts[k] + (k < 2 ? .1 : .02); });
  { const rest = CHANGED.map((c, i) => c && flipAt[i] === Infinity ? i : -1).filter(i => i >= 0)
      .sort((a, b) => cellSW(a)[0] - cellSW(b)[0] || cellSW(a)[1] - cellSW(b)[1]);
    rest.forEach((i, k) => { flipAt[i] = lerp(A.wave[0], A.wave[1], k / (rest.length - 1)); }); }

  const Lk = { fall: 16, drop: [18.3, 20], enter: i => i < 10 ? 20.15 + .25 * i : 26 + .0001, swap: 24.5, slam: 26, home: 28 };
  const swapAt = i => Lk.swap + (cellSW(i)[0] + HALF) / (2 * HALF) * .55 + hash01(i) * .08;
  const fallAt = i => Lk.fall + (cellSW(i)[0] + HALF) / (2 * HALF) * .5 + hash01(i + 9) * .1;

  const scanAt = i => 4.25 + i * .02;
  const setTile = (o, i, u, at, liveY, dur = .17) => {
    const k = clamp((u - at) / dur), red = CHANGED[i] && k >= .5;
    o.cap.material = topped(red ? M.red : M.cell, red ? F.red[NEW[i]] : F.light[OLD[i]]);
    const a = CHANGED[i] ? (k < .5 ? k * Math.PI : (k - 1) * Math.PI) : 0;
    o.cap.rotation.x = -a;
    o.cap.position.y = liveY - .1 + Math.sin(k * Math.PI) * G * .5;
  };
  function drawPlain(u, fast) {
    plain.tiles.forEach((o, i) => {
      setTile(o, i, u, flipAt[i], 0, A.feature.includes(i) ? .11 : .17);
      const x = u - scanAt(i);                         // you read it once, character by character
      if (x > 0 && x < .3) { o.cap.position.y += Math.sin(x / .3 * Math.PI) * .5; if (x < .2) o.cap.material = topped(M.blue, F.blue[OLD[i]]); }
    });
    plain.blocks.forEach((b, i) => {
      const [s, w, leg, drop = 0] = travel(i, A.enter(i), u, i >= 10);
      b.position.set(...P3(s, w, BH / 2 + .01 + drop));
      const evil = i >= 10 && s > -HALF * .55;
      b.material = evil ? topped(T.stolen, T.stolen) : topped(M.ink, T.held);
      const p = i >= 10 ? prog(s, -HALF * .55 - .01, -HALF * .55 + 2.4) : 0;
      b.rotation.set(0, 0, 0); const q = 1 + Math.sin(p * Math.PI) * .16; b.scale.set(q, 1, q);
      b.visible = drop > -30;
    });
  }
  const STOP = -EDGE - .0;                             // the front block's centre when its face meets the first pins
  function drawLocked(u, noHome) {
    const dropK = u < Lk.drop[0] ? 0 : prog(u, Lk.drop[0], Lk.drop[1]);
    locked.tiles.forEach((o, i) => {
      const a = val(OLD, i), n = val(NEW, i);
      const f = E.in(prog(u, fallAt(i), fallAt(i) + .3)), bounce = Math.max(0, Math.sin(prog(u, fallAt(i) + .3, fallAt(i) + .46) * Math.PI)) * .25;
      const sw = spring(u - swapAt(i), 2.6, 8);
      const lv = lerp(a, n, sw);                       // the digit the contract runs now
      const y = lerp(0, -DEPTH + lv * U, f) + bounce;  // top of the running code's pin
      setTile(o, i, u, swapAt(i) - .05, y);
      o.pin.material = CHANGED[i] && u > swapAt(i) + .04 ? M.red : M.side;
      const ph = Math.max(.02, y - .2 + DEPTH + .2); o.pin.scale.y = ph; o.pin.position.y = -DEPTH - .2 + ph / 2;
      // the approved half: cut to the approved digit, flush on top when both agree
      const kh = (15 - a) * U + .001; o.key.scale.y = Math.max(.12, kh);
      const lift = 13.5 * (1 - (dropK < .82 ? lerp(0, .86, E.out(dropK / .82)) : lerp(.86, 1, E.in((dropK - .82) / .18))));
      o.key.visible = u > Lk.drop[0];
      o.key.position.y = y + o.key.scale.y / 2 + lift + .004;
      const jolt = u - Lk.slam - Math.max(0, cellSW(i)[0] + HALF) * .02;   // the wall takes the hit
      const jq = jolt > 0 && jolt < .7 ? Math.sin(jolt * 34) * Math.exp(-jolt * 7) * .5 * Math.exp(-(cellSW(i)[0] + HALF) * .16) : 0;
      { const [cs, cw] = cellSW(i), q = P3(cs + jq, cw); o.key.position.x = q[0]; o.key.position.z = q[2]; }
      if (kh < .12) o.key.position.y = y + .06 + lift;
    });
    let ahead = 0;
    locked.blocks.forEach((b, i) => {
      const L = legs(i); let s, w;
      b.material = topped(M.ink, T.held); b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1);
      if (i < 10) [s, w] = travel(i, Lk.enter(i), u);
      else {
        const j = i - 10, hit = Lk.slam + j * .11, rest = STOP - j * (B + .06);
        const from = L.s0, d = rest - from, T1 = .55 + j * .1, k = (u - hit + T1) / T1;
        if (k <= 0) { s = from; w = L.w0; }
        else if (k < 1) { s = from + herm(d, T1, 0, 20, k); w = lerp(L.w0, 0, E.sine(clamp(k * 1.5))); }
        else { const x = u - hit; s = rest - Math.abs(Math.sin(x * 11)) * Math.exp(-x * 7) * (.9 - j * .1); w = 0;
          b.rotation[VERT ? 'x' : 'z'] = (VERT ? -1 : -1) * Math.sin(x * 11) * Math.exp(-x * 7) * (j === 0 ? .2 : .05); }
        if (j && k > .5 && s > ahead - B - .04) s = ahead - B - .04;   // blocks shove each other, never overlap
        ahead = s;
        if (!noHome && u > Lk.home) {
          const a = Lk.home + (4 - j) * .14, kk = E.io(prog(u, a, a + .7)); s = lerp(rest, L.s0, kk); w = lerp(0, L.w0, E.sine(prog(u, a + .2, a + .7)));
          if (kk > .5) b.material = topped(M.blue, T.kept);
        }
      }
      b.position.set(...P3(s, w, BH / 2 + .01 + Math.abs(Math.sin(b.rotation[VERT ? 'x' : 'z'])) * B / 2));
    });
  }

  // ---------- cameras: [start, end, poseA, poseB, ease] ; size = world units over the frame height ----------
  const pose = (lane, s, w, size, o = {}) => ({ lane, s, w, y: 0, size, yaw: 0, pitch: 90, roll: 0, fov: 2, ...o });
  const SHOTS = window.FILM_SHOTS({ pose, HALF, EDGE, V0, CROSS, YL, YX, G, A, Lk, cellSW, DEPTH, VERT });
  const applyCam = t => {
    let sh = SHOTS[0]; for (const x of SHOTS) if (t >= x[0] - 1e-6) sh = x;
    const k = E[sh[4] || 'lin'](prog(t, sh[0], sh[1])), a = sh[2], b = sh[3] || a, p = {};
    for (const q of ['s', 'w', 'y', 'yaw', 'pitch', 'roll', 'fov']) p[q] = lerp(a[q], b[q], k);
    p.size = Math.exp(lerp(Math.log(a.size), Math.log(b.size), k));
    p.off = lerp(a.lane === 'p' ? -OFF : a.lane === 'l' ? OFF : 0, b.lane === 'p' ? -OFF : b.lane === 'l' ? OFF : 0, k);
    if (sh[5]) sh[5](p, t);
    for (const [at, amp] of [[Lk.slam, .85], [Lk.drop[1], .16], [31, .22], [16.55, .1]]) if (t >= at && t < at + .6) { const x = t - at; p.y += amp * Math.exp(-x * 8) * Math.sin(x * 62); p.s += amp * .6 * Math.exp(-x * 8) * Math.cos(x * 55); }
    const [x, y, z] = P3(p.s, p.w, p.y), yaw = THREE.MathUtils.degToRad(p.yaw), pit = THREE.MathUtils.degToRad(p.pitch);
    const tx = x + (VERT ? p.off : 0), tz = z + (VERT ? 0 : p.off), d = p.size / 2 / Math.tan(THREE.MathUtils.degToRad(p.fov) / 2);
    camera.fov = p.fov; camera.near = Math.max(.5, d - 90); camera.far = d + 260;
    camera.position.set(tx + Math.sin(yaw) * Math.cos(pit) * d, y + Math.sin(pit) * d, tz + Math.cos(yaw) * Math.cos(pit) * d);
    camera.rotation.set(-pit, yaw, THREE.MathUtils.degToRad(p.roll)); camera.updateProjectionMatrix();
    const R = clamp(p.size * 1.25, 12, 46), sc = sun.shadow.camera;
    sun.target.position.set(tx, 0, tz); sun.position.copy(SUN).multiplyScalar(80).add(sun.target.position);
    sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 10; sc.far = 170; sc.updateProjectionMatrix();
    sun.shadow.intensity = p.pitch > 80 ? clamp((90 - p.pitch) / 10) : 1;
    return p;
  };

  // ---------- type ----------
  const layer = document.getElementById('type');
  const caps = window.FILM_TEXT(VERT).map(c => {
    const el = document.createElement('div'); el.className = 'cap ' + (c.cls || ''); el.dataset.omId = c.id; el.setAttribute('data-layout-allow-overlap', ''); 
    el.innerHTML = c.lines.map(l => `<div class="ln">${l.split(' ').map(w => `<span class="w"><i>${w}</i></span>`).join(' ')}</div>`).join('');
    layer.append(el); return { ...c, el, words: [...el.querySelectorAll('i')] };
  });
  const drawType = t => {
    for (const c of caps) {
      const on = t >= c.at && t < c.out; c.el.style.opacity = on ? 1 : 0; if (!on) continue;
      c.words.forEach((w, i) => {
        const a = c.at + i * (c.stagger ?? .06), k = E.expo(prog(t, a, a + .42)), x = c.cut ? 0 : E.in(prog(t, c.out - .16, c.out));
        w.style.transform = `translateY(${((1 - k) * 125 - x * 125).toFixed(2)}%)`;
      });
    }
    window.FILM_DOM(t, { E, prog, lerp, clamp, VERT, TOTAL, flipAt, A, Lk, spring });
  };

  // ---------- draw ----------
  function draw(t) {
    t = clamp(t, 0, END);
    const compare = t >= 30 && t < 34, act2 = t >= 16;
    plain.root.visible = !act2 || compare; locked.root.visible = act2;
    if (!act2) drawPlain(t < 14 ? t : t < 14.35 ? 14 : lerp(14, -3, E.io(prog(t, 14.35, 15.95))));
    else if (compare) drawPlain(t - 31 + 10.75);
    if (act2) drawLocked(compare ? t - 5 : t, compare || t >= 34);
    applyCam(t);
    drawType(t);
    const band = window.FILM_DOM.band || 0;            // 9:16: a clear header the road passes under
    renderer.setScissorTest(false); renderer.setClearColor(C.bg, 1); renderer.clear();
    if (band) { renderer.setScissorTest(true); renderer.setScissor(0, 0, W, H - band); }
    if (t < 36.6) renderer.render(scene, camera);
  }

  // ---------- what the soundtrack needs to know ----------
  window.FILM_EVENTS = () => {
    const ev = [], pan = s => clamp(s / 22, -.8, .8), add = (kind, at, o = {}) => { if (at >= 0 && at < END) ev.push({ kind, at: +at.toFixed(4), ...o }); };
    for (let i = 0; i < 10; i++) { add('roll', A.enter(i), { pan: -.4, i }); add('land', landing(i, A.enter(i)), { pan: .4, i }); add('roll', Lk.enter(i), { pan: -.4, i }); add('land', landing(i, Lk.enter(i)), { pan: .4, i }); }
    for (let i = 10; i < 15; i++) { add('roll', A.enter(i), { pan: -.3, i }); add('steal', A.enter(i) + TURN, { pan: .1, i: i - 10 }); add('slam', Lk.slam + (i - 10) * .11, { i: i - 10 }); add('steal2', 31 + (i - 10) * .25, { pan: .3, i: i - 10 }); add('home', Lk.home + (14 - i) * .14 + .7, { pan: -.5, i: 14 - i }); add('slam', 31 + (i - 10) * .11, { i: i - 10, soft: 1 }); }
    CHANGED.forEach((c, i) => { if (!c) return; add('flap', flipAt[i], { big: A.feature.includes(i) ? 1 : 0, pan: pan(cellSW(i)[0]), i }); add('pin', swapAt(i), { d: val(NEW, i) - val(OLD, i), pan: pan(cellSW(i)[0]), i }); });
    for (let i = 0; i < 64; i++) add('scan', scanAt(i), { v: val(OLD, i), pan: pan(cellSW(i)[0]), i });
    for (let i = 0; i < 64; i++) add('drop', fallAt(i) + .3, { v: val(OLD, i), pan: pan(cellSW(i)[0]), i });
    add('click', Lk.drop[1]); add('rewind', 14.35, { dur: 1.6 }); add('stamp', 12);
    return ev.sort((a, b) => a.at - b.at);
  };

  const tl = gsap.timeline({ paused: true });
  for (const [n, at] of [['hook', 0], ['checked', 3.5], ['swap', 6], ['paid', 10], ['stolen', 12], ['rewind', 14], ['shape', 16], ['flush', 20], ['jam', 24], ['refused', 28], ['compare', 30], ['line', 34], ['end', 36]]) tl.addLabel('scene:' + n, at);
  tl.to({}, { duration: END }, 0);
  const ready = Promise.all([document.fonts.load(`500 300px ${MONO}`), document.fonts.load(`700 200px ${MONO}`), document.fonts.load(`700 150px ${SANS}`), document.fonts.load(`800 100px ${SANS}`)])
    .then(() => { texes.forEach(f => f()); draw(tl.time()); });
  Object.assign(window.FILM_DOM, VERT ? { S: 1.7, x: 10, y: 170, cx: 540, cy: 960 } : { S: 1.6, x: 44, y: 40, cx: 960, cy: 540 });
  window.FILM_READY = ready; window.FILM_DRAW = draw;
  OM.clock(tl, draw, END);
  window.__timelines = window.__timelines || {}; window.__timelines.film = tl;
})();
