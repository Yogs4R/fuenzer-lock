/* The DOM over the WebGL canvas, shared by both formats. */
(() => {
  const V = document.documentElement.dataset.format === '9x16', W = V ? 1080 : 1920, H = V ? 1920 : 1080;
  const code = V ? ['fuenzer_lock::check(', '  &env, &strategy)?;'] : ['fuenzer_lock::check(&env, &strategy)?;'];
  const cell = [[48, 65], [68, 85], [89, 105], [109, 125]], row = [[55, 70], [74, 89], [93, 107], [110, 124]];
  document.getElementById('film').innerHTML = `
  <canvas id="gl" width="${W}" height="${H}" data-om-id="scene"></canvas>
  ${V ? '<div id="band-line"></div>' : ''}
  <div id="m-hash" class="mono" data-om-id="hash">hash 26a8e406...fbfb11b6</div>
  <div id="m-count" class="mono" data-om-id="count"><span>0 of 64</span> characters changed</div>
  <div id="m-code" class="mono" data-om-id="error">Error 7002: CodeChanged</div>
  <div id="m-zero" class="big" data-om-id="zero">0 XLM stolen</div>
  <div id="cmp">
    <div class="side a"><b>Plain vault</b><span class="num" id="cmp-p">0 XLM</span><em>stolen</em></div>
    <div class="side b"><b>With Fuenzer Lock</b><span class="num">0 XLM</span><em>stolen</em></div>
  </div>
  <div id="type"></div>
  <div id="red" class="slab"><div id="red-n">50 XLM</div><div class="mask"><div id="red-s">stolen.</div></div>
    <div id="red-b">${'<i></i>'.repeat(5)}</div></div>
  <div id="blue" class="slab" data-code="${code.join('.')}"><div id="blue-in"><div id="blue-t">One check,${V ? '<br>right before<br>' : ' right before '}you pay.</div>
    <pre id="blue-c">${code.map((l, i) => (i ? '<span>\n</span>' : '') + [...l].map(c => `<span>${c === '&' ? '&amp;' : c}</span>`).join('')).join('')}</pre></div></div>
  <div id="end" class="slab">
    <div id="mark"><div id="mark-g">${row.map((r, j) => cell.map((c, i) => `<i style="left:calc(var(--S)*${c[0]}px);top:calc(var(--S)*${r[0]}px);width:calc(var(--S)*${c[1] - c[0]}px);height:calc(var(--S)*${r[1] - r[0]}px)${i === 2 && j === 1 ? ';background:#D43A2A' : ''}"></i>`).join('')).join('')}</div>
      <img id="mark-img" src="assets/brand/logo-6x.png" alt=""></div>
    <div id="e-name">Fuenzer Lock</div>
    <div id="e-l1">When the code changes,</div><div id="e-l2">the money stops.</div>
    <div id="e-strip"><div id="e-cells">${'<i></i>'.repeat(64)}</div><b id="e-sq"></b></div>
    <div id="e-url">lock.fuenzer.web.id</div><div id="e-git">github.com/Yogs4R/fuenzer-lock</div>
    <div id="e-note">Testnet demo. Not audited.</div>
  </div>
  <audio id="om-sound" src="assets/soundtrack.m4a" data-start="0" data-duration="44.6" data-track-index="9"></audio>`;
  if (V) document.getElementById('film').classList.add('v');
})();
