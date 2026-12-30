/* What the camera, the type and the flat layers do. film.js owns the world. */
window.FILM_SHOTS = ({ pose, HALF, G, A, Lk, cellSW, DEPTH, VERT }) => {
  const at = (i, o) => { const [s, w] = cellSW(i); return pose('p', s, w, (VERT ? 1.75 : .98) * G, o); };
  const macro = A.cuts.map((t, k) => {
    const end = A.cuts[k + 1] ?? 8, r = [-5, 6, -7, 5, -4, 7][k];
    return [t, end, at(A.feature[k], { roll: r }), at(A.feature[k], { roll: r * .3, size: (VERT ? 1.5 : .84) * G }), 'lin'];
  });
  if (!VERT) return [
    [0, 1.75, pose('p', -7.5, -.9, 8, { roll: 6 }), pose('p', 2, -1.3, 9, { roll: 3 }), 'lin'],
    [1.75, 2.75, pose('p', 2, -1.3, 9, { roll: 3 }), pose('p', 0, -.6, 32.5), 'xio'],
    [2.75, 3.5, pose('p', 0, -.6, 32.5), pose('p', 0, -.6, 31.3), 'lin'],
    [3.5, 4.1, pose('p', 0, -.6, 31.3), pose('p', 0, -.75, 10.4), 'xio'],
    [4.1, 6, pose('p', 0, -.75, 10.4), pose('p', 0, -.62, 9.3), 'lin'],
    ...macro,
    [8, 9.7, pose('p', 0, -.7, 9.9), pose('p', 0, -.85, 10.7), 'lin'],
    [9.7, 10.3, pose('p', 0, -.85, 10.7), pose('p', -9, -1.6, 15), 'io'],
    [10.3, 12, pose('p', -9, -1.6, 15), pose('p', 11, -1.6, 14), 'sine'],
    [12, 14, pose('p', 0, -.6, 31.3), pose('p', 0, -.6, 31.3), 'lin'],
    [14, 16, pose('p', 0, -.6, 31.3), pose('p', 0, -.6, 30), 'lin'],
    [16, 17.9, pose('l', 0, -.6, 30), pose('l', 1.6, 0, 18, { y: -.9, yaw: -30, pitch: 24, fov: 26 }), 'out5'],
    [17.9, 18.5, pose('l', 1.6, 0, 18, { y: -.9, yaw: -30, pitch: 24, fov: 26 }), pose('l', 1.4, 0, 16.6, { y: -.9, yaw: -20, pitch: 22, fov: 26 }), 'lin'],
    [18.5, 20, pose('l', 1.4, 0, 16.6, { y: -.9, yaw: -20, pitch: 22, fov: 26 }), pose('l', -.4, 1.5, 11.4, { y: -4, yaw: 8, pitch: 7, fov: 26 }), 'sine'],
    [20, 20.5, pose('l', -.4, 1.5, 11.4, { y: -4, yaw: 8, pitch: 7, fov: 26 }), pose('l', -.4, 1.5, 11, { y: -4, yaw: 9, pitch: 8, fov: 26 }), 'lin'],
    [20.5, 22.4, pose('l', -.4, 1.5, 11, { y: -4, yaw: 9, pitch: 8, fov: 26 }), pose('l', 1, 0, 16.5, { y: 1.6, yaw: 52, pitch: 17, fov: 38 }), 'io'],
    [22.4, 24, pose('l', 1, 0, 16.5, { y: 1.6, yaw: 52, pitch: 17, fov: 38 }), pose('l', 3, 0, 19.5, { y: 2.6, yaw: 38, pitch: 30, fov: 34 }), 'sine'],
    [24, 25.25, pose('l', -4.5, 0, 17, { y: .8, yaw: 22, pitch: 27, fov: 34 }), pose('l', -4.5, 0, 17.6, { y: 1.4, yaw: 14, pitch: 24, fov: 34 }), 'sine'],
    [25.25, 26, pose('l', -4.5, 0, 17.6, { y: 1.4, yaw: 14, pitch: 24, fov: 34 }), pose('l', -7.6, 0, 11.6, { y: 2.4, yaw: 24, pitch: 15, fov: 40 }), 'io'],
    [26, 28, pose('l', -7.6, 0, 11.6, { y: 2.4, yaw: 24, pitch: 15, fov: 40 }), pose('l', -7.2, 0, 10.6, { y: 2.4, yaw: 30, pitch: 13, fov: 40 }), 'out'],
    [28, 28.9, pose('l', -7.2, 0, 10.6, { y: 2.4, yaw: 30, pitch: 13, fov: 40 }), pose('l', -13.4, 0, 20.5, { y: 3.4, yaw: 16, pitch: 44, fov: 30 }), 'io'],
    [28.9, 30, pose('l', -13.4, 0, 20.5, { y: 3.4, yaw: 16, pitch: 44, fov: 30 }), pose('l', -13.8, 0, 19.8, { y: 3.4, yaw: 12, pitch: 46, fov: 30 }), 'lin'],
    [30, 34, pose('', 8.7, -2.2, 47, { yaw: -7, pitch: 45, fov: 20 }), pose('', 8.5, -2, 45.5, { yaw: 4, pitch: 51, fov: 20 }), 'lin'],
    [34, 45, pose('l', 0, 0, 10), null, 'lin'],
  ];
  return [
    [0, 1.75, pose('p', -5.8, .3, 15, { roll: -8 }), pose('p', 4.5, 0, 17, { roll: -4 }), 'lin'],
    [1.75, 2.75, pose('p', 4.5, 0, 17, { roll: -4 }), pose('p', 9, 0, 61), 'xio'],
    [2.75, 3.5, pose('p', 9, 0, 61), pose('p', 8.8, 0, 60), 'lin'],
    [3.5, 4.1, pose('p', 8.8, 0, 60), pose('p', 3.6, 0, 24.6), 'xio'],
    [4.1, 6, pose('p', 3.6, 0, 24.6), pose('p', 3.45, 0, 23.6), 'lin'],
    ...macro,
    [8, 9.7, pose('p', 3.5, 0, 24), pose('p', 3.8, 0, 26), 'lin'],
    [9.7, 10.3, pose('p', 3.8, 0, 26), pose('p', -1, 0, 31), 'io'],
    [10.3, 12, pose('p', -1, 0, 31), pose('p', 12, 0, 30), 'sine'],
    [12, 14, pose('p', 8.8, 0, 60), null, 'lin'],
    [14, 16, pose('p', 8.8, 0, 60), pose('p', 8.6, 0, 59), 'lin'],
    [16, 17.9, pose('l', 8.6, 0, 59), pose('l', 1, 0, 34, { y: 0, yaw: 38, pitch: 27, fov: 26 }), 'out5'],
    [17.9, 18.5, pose('l', 1, 0, 34, { y: 0, yaw: 38, pitch: 27, fov: 26 }), pose('l', 1, 0, 32, { y: 0, yaw: 44, pitch: 25, fov: 26 }), 'lin'],
    [18.5, 20, pose('l', 1, 0, 32, { y: 0, yaw: 44, pitch: 25, fov: 26 }), pose('l', 0, 3, 29, { y: -5.5, yaw: 82, pitch: 9, fov: 26 }), 'sine'],
    [20, 20.5, pose('l', 0, 3, 29, { y: -5.5, yaw: 82, pitch: 9, fov: 26 }), pose('l', 0, 3, 28.4, { y: -5.5, yaw: 82, pitch: 10, fov: 26 }), 'lin'],
    [20.5, 22.4, pose('l', 0, 3, 28.4, { y: -5.5, yaw: 82, pitch: 10, fov: 26 }), pose('l', 1, 0, 29, { y: 2, yaw: 14, pitch: 28, fov: 38 }), 'io'],
    [22.4, 24, pose('l', 1, 0, 29, { y: 2, yaw: 14, pitch: 28, fov: 38 }), pose('l', 4, 0, 33, { y: 2, yaw: 20, pitch: 38, fov: 34 }), 'sine'],
    [24, 25.25, pose('l', 0, 0, 27, { y: 2, yaw: 32, pitch: 30, fov: 34 }), pose('l', -1, 0, 28, { y: 2, yaw: 40, pitch: 27, fov: 34 }), 'sine'],
    [25.25, 26, pose('l', -1, 0, 28, { y: 2, yaw: 40, pitch: 27, fov: 34 }), pose('l', -4.6, 2.4, 26, { y: 2.6, yaw: 66, pitch: 15, fov: 34 }), 'io'],
    [26, 28, pose('l', -4.6, 2.4, 26, { y: 2.6, yaw: 66, pitch: 15, fov: 34 }), pose('l', -4.6, 2.4, 24.5, { y: 2.8, yaw: 71, pitch: 13, fov: 34 }), 'out'],
    [28, 28.9, pose('l', -4.6, 2.4, 24.5, { y: 2.8, yaw: 71, pitch: 13, fov: 34 }), pose('l', -5, 0, 41, { y: 2, yaw: 10, pitch: 48, fov: 30 }), 'io'],
    [28.9, 30, pose('l', -5, 0, 41, { y: 2, yaw: 10, pitch: 48, fov: 30 }), pose('l', -5.2, 0, 40, { y: 2, yaw: 6, pitch: 50, fov: 30 }), 'lin'],
    [30, 34, pose('', 0, 0, 67, { y: -1, yaw: -9, pitch: 48, fov: 20 }), pose('', 0, 0, 65, { y: -1, yaw: 7, pitch: 54, fov: 20 }), 'lin'],
    [34, 45, pose('l', 0, 0, 10), null, 'lin'],
  ];
};

window.FILM_TEXT = V => [
  { id: 'c-pays', at: -1, out: 3.5, cls: 'over', lines: V ? ['Your contract', 'pays another', 'contract.'] : ['Your contract pays', 'another contract.'] },
  { id: 'c-checked', at: 3.7, out: 5.98, lines: ['You checked its code.'].flatMap(l => V ? ['You checked', 'its code.'] : [l]) },
  { id: 'c-replaced', at: 8.02, out: 10, lines: V ? ['The owner', 'replaced it.'] : ['The owner replaced it.'] },
  { id: 'c-notice', at: 10.12, out: 12, cut: 1, lines: V ? ['Your contract', 'keeps paying.'] : ['Your contract keeps paying.'] },
  { id: 'c-same', at: 14.1, out: 15.9, stagger: .1, lines: V ? ['Same payment.', 'Now with', 'Fuenzer Lock.'] : ['Same payment.', 'Now with Fuenzer Lock.'] },
  { id: 'c-shape', at: 16.35, out: 18.4, lines: V ? ['Every version', 'has its', 'own shape.'] : ['Every version', 'has its own shape.'] },
  { id: 'c-approve', at: 18.55, out: 20.75, cls: 'low', lines: V ? ['Approve the one', 'you trust.'] : ['Approve the one you trust.'] },
  { id: 'c-moves', at: 21.2, out: 23.95, lines: V ? ['Same code?', 'Money moves.'] : ['Same code? Money moves.'] },
  { id: 'c-other', at: 24.05, out: 25.6, lines: V ? ['Different code?'] : ['Different code?'] },
  { id: 'c-stops', at: 26.75, out: 28, lines: V ? ['The money', 'stops.'] : ['The money', 'stops.'] },
  { id: 'c-refused', at: 28.3, out: 30, cut: 1, lines: V ? ['Refused.', 'It never left', 'your wallet.'] : ['Refused.', 'It never left your wallet.'] },
  { id: 'c-moment', at: 30.05, out: 34, cut: 1, lines: V ? ['Same payment.', 'Same moment.'] : ['Same payment. Same moment.'] },
];

// flat layers: the red slab, the blue slab, small mono read-outs, the end card
window.FILM_DOM = (t, { E, prog, lerp, clamp, VERT, TOTAL, flipAt, A, Lk, spring }) => {
  const $ = id => FILM_DOM[id] ||= document.getElementById(id);
  const show = (id, on, y = 0) => { const e = $(id); e.style.opacity = on; if (y !== null) e.style.transform = `translateY(${y.toFixed(2)}px)`; };
  const between = (a, b) => t >= a && t < b;
  const rise = (id, a, b, d = 26) => { const k = E.expo(prog(t, a, a + .4)); show(id, between(a, b) ? Math.min(1, k * 1.4) : 0, (1 - k) * d); };

  // the running code, in words
  const n = flipAt.filter(f => t >= f + .085).length;
  rise('m-hash', 4.1, 5.98);
  const cnt = $('m-count'); cnt.firstElementChild.textContent = `${Math.min(n, TOTAL)} of 64`;
  show('m-count', between(8, 10) ? 1 : 0);

  // 50 XLM stolen
  const red = $('red'); red.style.opacity = between(12, 14) ? 1 : 0;
  if (between(12, 14)) {
    const x = t - 12, s = 1 + .5 * Math.exp(-x * 13) - Math.exp(-x * 13) * .5 * 0;
    $('red-n').style.transform = `scale(${(s + x * .018).toFixed(4)})`;
    const k = E.expo(prog(t, 12.5, 12.9)); $('red-s').style.transform = `translateY(${((1 - k) * 120).toFixed(2)}%)`;
    [...$('red-b').children].forEach((b, i) => {
      const go = prog(t, 13 + (4 - i) * .125, 13.42 + (4 - i) * .125), inn = E.expo(prog(t, 12.06 + i * .06, 12.4 + i * .06));
      const d = E.in(go) * (VERT ? 1300 : 2100);
      b.style.transform = `translateX(${(d - (1 - inn) * 500).toFixed(1)}px)`; b.style.opacity = inn > 0 ? 1 : 0;
    });
  }

  if (VERT) { // a header the money slides under, wherever the road fills the tall frame
    const b = t < 6 || between(8, 12) || between(14, 16) ? 1 : t < 16.4 && t >= 16 ? 1 - E.in(prog(t, 16, 16.35)) : between(28, 30) ? E.expo(prog(t, 28, 28.35)) : 0;
    FILM_DOM.band = Math.round(b * 570); $('band-line').style.transform = `translateY(${Math.round(b * 570) - 6}px)`;
  }
  rise('m-code', 27.15, VERT ? 28 : 30);
  rise('m-zero', 28.75, 30);

  // compare read-outs
  const hit = t >= 31;
  $('cmp').style.opacity = between(30, 34) ? 1 : 0;
  const stolen = hit ? Math.floor(clamp((t - 31) / .25 + 1.001, 0, 5)) * 10 : 0;
  $('cmp-p').textContent = `${stolen} XLM`; $('cmp-p').style.color = stolen ? 'var(--red-text)' : 'var(--ink)';
  const pop = 1 + .14 * Math.exp(-((t - 31) % .25 + (t > 32.25 ? t - 32 : 0)) * 12);
  $('cmp-p').style.transform = `scale(${(stolen ? pop : 1).toFixed(4)})`;

  // one line of code
  const blue = $('blue'); blue.style.opacity = between(34, 36) ? 1 : 0;
  if (between(34, 36)) {
    const full = blue.dataset.code, shown = Math.floor(prog(t, 34.1, 34.95) * full.length);
    [...$('blue-c').children].forEach((c, i) => { c.style.opacity = i < shown ? 1 : 0; });
    const k = E.expo(prog(t, 34.02, 34.45)); $('blue-t').style.transform = `translateY(${((1 - k) * 60).toFixed(1)}px)`; $('blue-t').style.opacity = k;
    $('blue-in').style.transform = `scale(${(1 + (t - 34) * .012).toFixed(4)})`;
  }

  // the mark: a hash grid close-up that turns out to be the logo
  const end = $('end'); end.style.opacity = t >= 36 ? 1 : 0;
  if (t >= 36) {
    const big = VERT ? 15 : 17, k = E.xio(prog(t, 36.35, 37.35)), z = Math.exp(lerp(Math.log(big), 0, k)) * (1 - .06 * prog(t, 36, 36.4) * (1 - k));
    const cx = 97, cy = 81.5; // the red cell, in the icon's own pixels
    const S = FILM_DOM.S, tx = lerp(FILM_DOM.cx - cx * S * z, FILM_DOM.x, k * 1), ty = lerp(FILM_DOM.cy - cy * S * z, FILM_DOM.y, k);
    $('mark').style.transform = `translate(${tx.toFixed(2)}px,${ty.toFixed(2)}px) scale(${z.toFixed(4)})`;
    $('mark-img').style.opacity = clamp((k - .55) / .4);
    [...$('mark-g').children].forEach((c, i) => { const p = spring(t - 36 - (i === 6 ? 0 : .04 + ((i * 7) % 16) * .012), 2.4, 13); c.style.transform = `scale(${Math.max(0, p).toFixed(4)})`; c.style.opacity = k > .97 ? 0 : 1; });
    // the whole film once more, small: the code changes ahead, the money stops on the last chord
    const strip = $('e-strip'), cells = $('e-cells').children, stop = 41, w = (VERT ? 952 : 1728) / 64;
    strip.style.opacity = prog(t, 39.6, 39.8);
    for (let i = 0; i < 64; i++) {
      const f = 41 + (63 - i) * .016, c = cells[i], isRed = i > stop && t >= f;
      c.style.background = isRed ? 'var(--red)' : '#D5D9DC';
      c.style.transform = `scaleY(${(i > stop ? 1 + 1.6 * Math.sin(Math.PI * prog(t, f, f + .2)) + (isRed ? 1.2 : 0) : 1).toFixed(3)})`;
    }
    const sz = VERT ? 44 : 52, x1 = (stop + 1) * w - sz - 2, x = t < 42 ? lerp(-sz * 5, x1, prog(t, 39.9, 42)) : x1 - Math.abs(Math.sin((t - 42) * 13)) * Math.exp(-(t - 42) * 7) * 26;
    $('e-sq').style.transform = `translateX(${x.toFixed(2)}px)`;
    for (const [id, a] of [['e-name', 37.05], ['e-l1', 37.75], ['e-l2', 38], ['e-url', 38.75], ['e-git', 38.95], ['e-note', 39.5]]) {
      const q = E.expo(prog(t, a, a + .55)); const e = $(id); e.style.opacity = Math.min(1, q * 1.3); e.style.transform = `translateY(${((1 - q) * 40).toFixed(2)}px)`;
    }
  }
};
