#!/usr/bin/env python3
"""Cuts the public domain recordings of the disaster mode into one mp3 and writes the table of contents.
python3 -I tools/disaster_sound.py <directory with the originals, named <freesound id>.mp3> [1|2]     needs ffmpeg and numpy
-> set 1 (burst, fire, wind): assets/disaster-sound.mp3 and src/disaster/nuke/sound_map.js; set 2 (water, tornado, earthquake, silo): assets/disaster-sound2.mp3 and src/disaster/sound_map2.js. Sources and licences: docs/SOUND_CREDITS.md
Layout: .5 s with one click at .2 s (decoders shift mp3 by up to 50 ms, the player measures the click), then the pieces with gaps."""
import subprocess, sys, os, json, numpy as np
R = 24000; HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = sys.argv[1]
# name: (id, start s, length s, attack fade s, release fade s)
SHOTS = {
 'bang':   ('768370', 5.0, 3.0, .002, 1.0), 'boom': ('840508', 0, 6.1, .004, 1.6), 'crack': ('574412', .6, 12.6, .01, 4), 'crash': ('717844', 31.4, 15.6, .05, 5), 'roll': ('177477', 7.0, 24, 1.2, 7),
 'far1':   ('438538', 47.4, 8, .02, 2.5), 'far2': ('438538', 24.6, 7.4, .02, 2.5), 'fall': ('768370', 7.7, 5.4, .8, .7), 'slide': ('438683', 2.0, 11, 1.0, 3), 'rock': ('389303', 0, 9.5, .01, 2),
 'glass1': ('438324', 1.0, 6.2, .02, 1), 'glass2': ('575211', 0, 5.0, .01, .8), 'metal1': ('500008', 6, 8, .3, 2), 'metal2': ('59160', 56, 5, .2, 1.2) }
# loops: (id, start, length, crossfade)
LOOPS = { 'fire': ('483323', 46, 9, 2), 'crackle': ('513280', 0, 10, .6), 'gust': ('876000', 1, 13, 2.5), 'howl': ('573194', 60.3, 10.5, 1.5), 'rain': ('768870', 4, 8, 1.2) }
SHOTS2 = {
 'wave1': ('543819', 47, 7, .05, 2), 'wave2': ('543819', 19, 6, .3, 2), 'wood1': ('869103', 2, 6.3, .02, .8), 'wood2': ('438343', 20.8, 3.6, .02, .8), 'carhit': ('329516', 0, 1.6, .001, .6), 'carcrash': ('675916', 7, 5.4, .1, 1.2),
 'alarm1': ('588245', .5, 8, .05, .1), 'alarm2': ('383219', 5, 8, .05, .1), 'alarm3': ('758185', 28.5, 8, .05, .1), 'debris2': ('703247', 0, 3.4, .001, .8), 'concrete': ('321478', 0, .8, .001, .2), 'creak': ('698824', 59, 8, .02, .5), 'steam': ('457294', 6.6, 8, .1, 1.5), 'bricks': ('716255', 10, 6.5, .1, .8), 'sonic': ('668561', 1.85, 1.6, .01, .7), 'splash1': ('560886', .95, 1.5, .01, .5), 'engine': ('535776', 0, 10, .8, 3) }
# a list of sources is laid over each other: (id, start, share); last number: high-pass
LOOPS2 = { 'torrent': ('379905', 5, 8, 1.5), 'drain': ([('438835', 30, .6), ('184304', 9.5, 1)], 0, 7.5, 1.2), 'shingle': ('543819', 4.8, 6, 1.6), 'drip': ('162116', 28, 9, .6), 'freight': ('637569', 24, 8, 1.5), 'hail': ('162213', 4, 7, 1),
 'foil': ('620605', 12, 8, 1.5, 420), 'rattle': ([('232244', 18.5, .6), ('540904', 5, 1)], 0, 7, 1), 'motor': ('790822', 13, 7, 1),
 'blaze': ('564621', .5, 8, 1.5), 'plane': ('437726', 26, 7, 1.2), 'feet': ([('508410', 3.2, 1), ('612143', .3, .5)], 0, 4, .6), 'murmur': ('834339', 9, 9, 1.5) }
TWO = len(sys.argv) > 2 and sys.argv[2] == '2'
if TWO: SHOTS, LOOPS = SHOTS2, LOOPS2
def load(i, a, d): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', 'file:' + os.path.join(SRC, i + '.mp3'), '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32)[int(a * R):int((a + d) * R)].astype(float)
def hp(x, f=24):
    X = np.fft.rfft(x, len(x) + R); w = np.fft.rfftfreq(len(x) + R, 1 / R); return np.fft.irfft(X * (w / f) ** 2 / (1 + (w / f) ** 2))[:len(x)]
def loud(x):  # as in src/audio/bank.js: loudest 50 ms, bass below 160 Hz counts a fifth
    n = 1200; w = np.fft.rfftfreq(n, 1 / R); k = 1 / (1 + (w / 163) ** 2); q = (1 - np.sqrt(k)) ** 2 + .22 * k; best = 0
    for i in range(0, len(x) - n, n): best = max(best, 2 * (abs(np.fft.rfft(x[i:i + n])) ** 2 * q).sum() / n / n)
    return np.sqrt(best)
head = np.zeros(int(.5 * R)); head[int(.2 * R)] = .9; out = [head]; at = .5; M = {}
def put(name, x, loop, pad):
    global at
    pk = abs(x).max(); x = x * (.86 / pk); g = min(1.25 / .86, .24 / loud(x)); d = (len(x) - 2 * pad) / R; M[name] = [round(at + pad / R, 4), round(d, 4), round(float(g), 3)] + ([1] if loop else []); gap = np.zeros(int(.12 * R)); out.extend([x, gap]); at += (len(x) + len(gap)) / R
for n, (i, a, d, fi, fo) in SHOTS.items():
    x = hp(load(i, a, d)); t = np.arange(len(x)) / R; put(n, x * np.minimum(1, t / fi) * np.clip((len(x) / R - t) / fo, 0, 1) ** 1.5, 0, 0)
for n, (i, a, d, c, *h) in LOOPS.items():
    if isinstance(i, list): x = sum(v * k / np.sqrt((v ** 2).mean()) for v, k in ((hp(load(j, b, d + c + .01), 40)[:int((d + c) * R)], k) for j, b, k in i))
    else: x = hp(hp(load(i, a, d + c), h[0]), h[0]) if h else hp(load(i, a, d + c), 40)
    k = round(c * R); m = min(round(d * R), len(x) - k); w = np.linspace(0, 1, k); y = x[:m].copy(); y[:k] = y[:k] * np.sqrt(w) + x[m:m + k] * np.sqrt(1 - w)
    if n in ('crackle', 'drip', 'foil', 'rattle'):  # single loud pops would dominate the level
        s = np.sqrt((y ** 2).mean()); lim = 5 if n in ('foil', 'rattle') else 9; y = np.tanh(y / (s * lim)) * s * lim
    p = int(.08 * R); put(n, np.concatenate([y[-p:], y, y[:p]]), 1, p)
x = np.concatenate(out).astype(np.float32); dst = os.path.join(HERE, 'assets/disaster-sound%s.mp3' % ('2' if TWO else ''))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '56k', '-compression_level', '0', dst], input=x.tobytes(), check=True)
js = json.dumps(M).replace('"', '')
if TWO: open(os.path.join(HERE, 'src/disaster/sound_map2.js'), 'w').write("// Written by tools/disaster_sound.py. Pieces of assets/disaster-sound2.mp3, as in nuke/sound_map.js.\nexport const FILE2 = 'disaster-sound2.mp3', MAP2 = %s;\n" % js)
else: open(os.path.join(HERE, 'src/disaster/nuke/sound_map.js'), 'w').write("// Written by tools/disaster_sound.py. Pieces of assets/disaster-sound.mp3: [start s, length s, gain for equal loudness, 1 = loop]. CLICK: where the alignment click sits.\nexport const FILE = 'disaster-sound.mp3', FILE_RATE = %d, CLICK = .2, MAP = %s;\n" % (R, js))
print('%.1f s, %d KB' % (len(x) / R, os.path.getsize(dst) // 1024)); [print(k, v) for k, v in M.items()]
