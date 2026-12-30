# Fuenzer Lock launch film

| File | Format |
|---|---|
| `fuenzer-lock-16x9.mp4` | 1920 x 1080, 60 fps, H.264 and AAC, 44.6 s |
| `fuenzer-lock-9x16.mp4` | 1080 x 1920, same film, recomposed |

## Idea

Every one of the 64 hash characters is a pin, and the height of the pin is the character itself (0 to f).
Fuenzer Lock is the matching half, cut to the approved hash. While the contract runs that code, the road is
flush and the money crosses. When the owner replaces the code, 59 of 64 pins move and the money hits a wall.

Nothing is invented: the two hashes are `strategyHonest` and `strategyEvil` in `deployments/testnet.json`, and
the amounts, "59 of 64" and error 7002 come from `deployments/recorded-runs.json` and the website.

## Source

| File | What it does |
|---|---|
| `film.js` | The world, as one function of time: pins, money, lights, sound events |
| `direction.js` | Cameras for both formats, the words, the flat layers, the end card |
| `layers.js`, `film.css` | The type and layers over the canvas |
| `index.html`, `vertical/index.html` | The two formats |
| `tools/mix.py` | Edits the music on its bar lines and synthesises every sound effect |
| `tools/render.cjs` | Renders one format |

## Render

Needs Node.js, Playwright with Chromium, FFmpeg, and Python with numpy and scipy.

```sh
node tools/render.cjs index.html fuenzer-lock-16x9.mp4
node tools/render.cjs vertical/index.html fuenzer-lock-9x16.mp4
```

To watch it without rendering, serve this folder and run `__timelines.film.play()` in the console.

## Licences

See [LICENSES.md](LICENSES.md).
