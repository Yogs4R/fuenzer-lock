#!/usr/bin/env python3
"""Soundtrack: the music edited on its bar lines, and every effect synthesised here
from the event list the film exports, so each hit sits on the frame that causes it.
usage: mix.py events.json out.wav   (needs numpy, scipy, ffmpeg)"""
import json, subprocess, sys, os
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
SR, END = 48000, 44.6
N = int(SR * END); rng = np.random.default_rng(64)
here = os.path.dirname(os.path.abspath(__file__))
ev = json.load(open(sys.argv[1]))
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', here + '/../assets/music/forward-drive.mp3', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
trk = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
music, fx, wet = (np.zeros((N + SR * 4, 2)) for _ in range(3))
filt = lambda x, f, kind, o=2: sosfilt(butter(o, f, kind, fs=SR, output='sos'), x, axis=0)
T = lambda d: np.arange(int(SR * d)) / SR
noise = lambda d: rng.standard_normal(int(SR * d))
db = lambda x: 10 ** (x / 20)

# ---- music: Forward Drive, 120 bpm, bar n of the track starts at 0.24 + 2n seconds
def seg(at, src, dur, g=1.0, fi=.012, fo=.02):
    a = trk[int(src * SR):int((src + dur + fo) * SR)].copy()
    k = int(fi * SR); a[:k] *= np.linspace(0, 1, k)[:, None]; k = int(fo * SR); a[-k:] *= np.linspace(1, 0, k)[:, None]
    i = int(at * SR); music[i:i + len(a)] += a * g
seg(0, .24, 6, 1.32, .002); seg(6, 6.24, 8, .98, .003)                      # intro, then the lift on the first flipped character
seg(16, 78.24, 10, 1, .003, .012)               # the track's biggest lift lands on the drop into depth
seg(28, 108.24, 2, .9, .02)                     # the fill
seg(30, 110.24, 6, 1, .004)                     # both vaults, full band
seg(36, 168.24, 8.1, 1, .004, .1)               # the track's own ending under the end card
# 14.35 to 15.95: the last bars again, backwards and faster and faster
src = trk[int(4.24 * SR):int(14.24 * SR)][::-1]
d = 1.6; t = T(d); rate = .3 + 5.2 * (t / d) ** 1.6
pos = np.cumsum(rate); pos = np.minimum(pos, len(src) - 2).astype(int)
rw = filt(src[pos], 300, 'high') * np.minimum(1, t / .1)[:, None] * np.minimum(1, (d - t) / .02)[:, None] * .62
i = int(14.35 * SR); music[i:i + len(rw)] += rw

# ---- effects
def put(at, x, g=1., pan=0., send=0.):
    i = int(at * SR); l, r = np.cos((pan + 1) * np.pi / 4) * 1.2, np.sin((pan + 1) * np.pi / 4) * 1.2
    s = np.stack([x * l, x * r], 1) * g; fx[i:i + len(s)] += s
    if send: wet[i:i + len(s)] += s * send
env = lambda t, a, d: np.minimum(1, t / a) * np.exp(-t / d)
def tone(f0, f1, d, dec, glide=.03):
    t = T(d); f = f1 + (f0 - f1) * np.exp(-t / glide); return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(t, .001, dec)
def thock(p=1., hard=1.):                       # a heavy block set down
    t = T(.35); return tone(210 * p, 92 * p, .35, .07) + .35 * tone(640 * p, 520 * p, .35, .02) + hard * .3 * filt(noise(.35), [900, 5200], 'band') * env(t, .0005, .009)
def flap(big=0):                                # one split-flap character
    t = T(.16); x = filt(noise(.16), [1700, 7000], 'band') * env(t, .0004, .010) + .5 * filt(noise(.16), [500, 1500], 'band') * env(t, .001, .02)
    if big: x = np.pad(x, (0, int(.3 * SR))); x += 1.1 * tone(260, 96, .46, .08)[:len(x)]
    return x
SC = [0, 2, 4, 7, 9]                            # B major pentatonic: the hash digits play a tune in the track's key
note = lambda v: 246.94 * 2 ** ((SC[v % 5] + 12 * (v // 5)) / 12)
def mallet(f, dec=.16): t = T(.7); return (np.sin(2 * np.pi * f * t) + .28 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t / .03)) * env(t, .001, dec)
def slam():
    t = T(1.6); x = 1.25 * tone(120, 38, 1.6, .42, .05) + .9 * tone(300, 70, 1.6, .06)
    x += .8 * filt(noise(1.6), [180, 2600], 'band') * env(t, .0005, .05) + .4 * filt(noise(1.6), 3000, 'high') * env(t, .0005, .018)
    return np.tanh(1.5 * x)
def sweep(d, lo, hi, up=True):
    t = T(d); k = t / d; k = k if up else 1 - k; n = noise(d); out = np.zeros_like(n); B = 24
    for b in range(B):                          # a moving band, built from fixed ones
        c = lo * (hi / lo) ** (b / (B - 1)); w = np.exp(-((k * (B - 1) - b) / 1.6) ** 2)
        if w.max() > .01: out += filt(n, [c * .85, min(c * 1.18, SR * .45)], 'band', 1) * w
    return out * np.sin(np.pi * t / d) ** .7
for e in ev:
    k, at, i, pan = e['kind'], e['at'], e.get('i', 0), e.get('pan', 0)
    if k == 'land': put(at, thock(1 + .02 * i), .30, pan, .12)
    elif k == 'roll':
        put(at, thock(.86 + .03 * (i % 4), 1.3), .24, pan, .12)   # each block bumps onto the road, on the eighths
        put(max(0, at - .08), filt(noise(.34), [120, 700], 'band') * np.sin(np.pi * T(.34) / .34) ** 2, .16, pan)
    elif k == 'flap': put(at + (.05 if e['big'] else .08), flap(e['big']), .55 if e['big'] else .17, 0 if e['big'] else pan, .22 if e['big'] else .1)
    elif k in ('steal', 'steal2'):
        g = 1 if k == 'steal' else .6
        put(at, sweep(.3, 700, 6500), .30 * g, pan, .1); put(at, tone(520, 1500, .22, .07, .09), .10 * g, pan)
    elif k == 'scan': put(at, mallet(note(e['v']), .09), .06, pan, .5)
    elif k == 'drop': put(at, mallet(note(e['v']), .13), .085, pan, .5); put(at, thock(1.5, .6), .05, pan)
    elif k == 'pin': put(at, tone(130 + 10 * abs(e['d']), 240 + 34 * max(-3, e['d']), .22, .06, .05), .11, pan, .1); put(at + .02, flap(), .13, pan, .1)
    elif k == 'slam':
        soft = e.get('soft', 0); put(at, slam() if i == 0 else thock(.8 - .04 * i, 1.6), (.95 if i == 0 else .62) * (.62 if soft else 1), -.1 * i, .5 if i == 0 else .25)
    elif k == 'home': put(at, thock(1.15), .26, pan, .2); put(at, mallet(note(5 + i - 10), .3), .10, pan, .6)
    elif k == 'click':                          # the approved half seats on the code
        put(at - .055, flap(), .4, 0, .3); put(at, flap(1), .7, 0, .4); put(at, tone(150, 55, .6, .16), .5)
        for v, dt in ((2, 0), (5, .06), (7, .12)): put(at + dt, mallet(note(v), .5), .11, 0, .8)
    elif k == 'stamp': put(at, slam(), .75, 0, .35)
put(13.0, sweep(.95, 500, 7000), .20, .5, .2)   # the stolen blocks leave the red slab
put(14.0, flap(1), .5, 0, .6)                   # everything halts
put(16.0, tone(95, 36, 1.4, .4, .07), .55)      # the floor drops
put(18.4, sweep(1.55, 160, 900), .22, 0, .2)    # the approved half comes down
put(24.4, sweep(.75, 300, 3400), .26, 0, .2)
put(34.0, thock(.8, 1.4), .5, 0, .3)
for j in range(38): put(34.1 + .85 * j / 38, flap(), .10 + .03 * (j % 3), -.3 + j / 60)
put(36.0, slam(), .42, 0, .25)
for j in range(15): put(36.05 + .012 * j, thock(1.3 + .05 * j), .07, -.5 + j / 15)
put(36.45, sweep(.85, 5000, 350), .16, 0, .2); put(37.33, flap(1), .42, -.4, .4)
for v, dt in ((2, 0), (5, .08), (7, .16), (10, .24)): put(37.75 + dt, mallet(note(v), .5), .07, 0, .8)
for j in range(22): put(41 + j * .016, flap(), .10, .8 - j * .03, .1)
put(42.0, slam(), .34, .2, .3)                 # the money stops, on the music's last chord
fx = filt(fx, 28, 'high'); wet = filt(wet, 180, 'high')

# ---- a room, shared by the effects and by the music when it is cut off at the slam
t = T(1.9); ir = np.stack([filt(noise(1.9), [250, 6500], 'band') * np.exp(-t / .34) for _ in range(2)], 1); ir /= np.sqrt((ir ** 2).sum(0))
rev = lambda x: np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in range(2)], 1)
tail = np.zeros_like(music); a, b = int(25.6 * SR), int(26 * SR); tail[a:b] = music[a:b]
tail2 = np.zeros_like(music); a, b = int(13.6 * SR), int(14 * SR); tail2[a:b] = music[a:b]
rv = rev(tail + tail2 * .7); rv[:int(14 * SR)] = 0; rv[int(16 * SR):int(26 * SR)] = 0
bed = filt(np.stack([noise(2.0), noise(2.0)], 1), [90, 420], 'band') * np.sin(np.pi * T(2.0) / 2)[:, None] * .012   # near silence, not a hole
music[int(26 * SR):int(28 * SR)] += bed
# the music steps back a little under the big hits
duck = np.ones(len(music))
for at, dep, rel in ((12, .5, .35), (16, .25, .3), (20, .45, .3), (31, .45, .35), (36, .3, .3)):
    i = int(at * SR); x = T(rel * 4); duck[i:i + len(x)] *= 1 - dep * np.exp(-x / rel)
mix = music * duck[:, None] * .60 + rv * .55 + fx * .95 + rev(wet) * .5
mix = mix[:N]; k = int(.5 * SR); mix[-k:] *= np.linspace(1, 0, k)[:, None] ** 1.5
mix /= np.abs(mix).max() / .9
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'pcm_s24le', sys.argv[2]], stdin=subprocess.PIPE)
p.communicate(mix.astype(np.float32).tobytes())
for a in np.arange(0, END, 2):
    s = lambda x: 20 * np.log10(np.sqrt((x[int(a * SR):int(min(END, a + 2) * SR)] ** 2).mean()) + 1e-9)
    print(f'{a:4.0f}s mix {s(mix):6.1f}  fx {s(fx * .95):6.1f}  music {s(music * .6):6.1f}')
