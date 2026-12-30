#!/usr/bin/env node
// Renders one format. usage: node tools/render.cjs index.html|vertical/index.html out.mp4 [from] [to]
// Needs playwright, ffmpeg, python3 with numpy and scipy. The film is a pure function of time,
// so four browsers draw their own share of the frames and the shares are joined without re-encoding.
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const [page_, out, from = 0, to] = process.argv.slice(2), root = path.dirname(__dirname), FPS = 60, JOBS = 4;
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'film-')), tall = page_.includes('vertical');
  const open = async () => {
    const b = await chromium.launch({ args: ['--allow-file-access-from-files', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const p = await b.newPage({ viewport: tall ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 } });
    await p.goto('file://' + path.join(root, page_)); await p.evaluate(() => window.FILM_READY); return [b, p];
  };
  const [b0, p0] = await open();
  fs.writeFileSync(tmp + '/ev.json', JSON.stringify(await p0.evaluate(() => window.FILM_EVENTS())));
  const end = to ? +to : await p0.evaluate(() => window.__timelines.film.duration()); await b0.close();
  const sound = path.join(root, 'assets', tall ? 'soundtrack-9x16.m4a' : 'soundtrack.m4a');
  const snd = new Promise((ok, no) => spawn(path.join(__dirname, 'soundtrack.sh'), [tmp + '/ev.json', sound], { stdio: ['ignore', 'ignore', 'inherit'] }).on('close', c => c ? no(new Error('sound')) : ok()));
  const a = Math.round(from * FPS), n = Math.round(end * FPS) - a, share = Math.ceil(n / JOBS), parts = [];
  await Promise.all(Array.from({ length: JOBS }, async (_, j) => {
    const [b, p] = await open(), cdp = await p.context().newCDPSession(p), part = `${tmp}/${j}.mp4`; parts[j] = `file '${part}'`;
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', FPS, '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-g', FPS, '-threads', '1', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', part], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise(r => ff.on('close', r));
    for (let i = a + j * share; i < Math.min(a + n, a + (j + 1) * share); i++) {
      await p.evaluate(t => window.FILM_DRAW(t), i / FPS);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 97 });
      if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
    }
    ff.stdin.end(); await done; await b.close();
  }));
  await snd; fs.writeFileSync(tmp + '/list', parts.join('\n'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', tmp + '/list', '-ss', String(from), '-i', sound, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-t', String(end - from), '-movflags', '+faststart', out]);
  fs.rmSync(tmp, { recursive: true });
})();
