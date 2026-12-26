"""Numbers and one picture for renders of disaster_sound_test.mjs. python3 -I tools/disaster_sound_look.py <dir> <name>...   needs numpy and ffmpeg. -> <dir>/look.png (each row one render, log frequency upwards 30 Hz to 14 kHz, white line = calculated arrival)"""
import sys, json, wave, subprocess, numpy as np
d = sys.argv[1]; rows = []; E = [0, 70, 160, 400, 1200, 4000, 16000]
for n in sys.argv[2:]:
    w = wave.open(f'{d}/{n}.wav'); r = w.getframerate(); x = np.frombuffer(w.readframes(1 << 30), np.int16).reshape(-1, 2) / 32768; j = json.load(open(f'{d}/{n}.json')); m = x.mean(1); T = len(m) / r
    db = lambda v: 20 * np.log10(v + 1e-6); lev = [db(np.sqrt((x[i * r:(i + 1) * r] ** 2).mean())) for i in range(int(T))]
    a = j['arr']; k = 32; e = np.sqrt((m[:len(m) // k * k].reshape(-1, k) ** 2).mean(1)); on = next((i for i in range(int((j['pre'] + .3) * r / k), len(e)) if e[i] > .06), 0) * k / r
    jump = abs(np.diff(m)); q = jump.copy(); lo = int((a - .3) * r); clicks = int((q[:max(0, lo)] > .15).sum())
    print(f"{n}: arrival calc {a:.2f} heard {on:.2f} s, psi {j['psi'] or 0:.2f}, peak {db(j['pk']):.1f} dB, voices {j['voices']}, silence before {db(np.sqrt((x[int((j['pre']+.25)*r):max(int((j['pre']+.3)*r), int((a-.05)*r))]**2).mean())):.0f} dB, jumps>.15 before {clicks}"); print('  dB/s', ' '.join('%d' % v for v in lev))
    pw = [np.abs(x[int((a - .1 + i * .05) * r):int((a - .05 + i * .05) * r)]).max(initial=0) for i in range(16)]; print('  peak per 50 ms from -0.1 s', ' '.join('%d' % db(v) for v in pw))
    for t0, t1 in ((a, a + .4), (a + .4, a + 3), (a + 3, a + 10), (a + 10, a + 25), (a + 25, a + 45)):
        s = m[int(t0 * r):int(t1 * r)]
        if len(s) < r // 4: continue
        P = abs(np.fft.rfft(s * np.hanning(len(s)))) ** 2; f = np.fft.rfftfreq(len(s), 1 / r); tot = P.sum() + 1e-12; print(f"  +{t0-a:.1f}..{t1-a:.1f}s {db(np.sqrt((s**2).mean())):.0f} dB  bands% " + ' '.join('%d' % round(100 * P[(f >= E[b]) & (f < E[b + 1])].sum() / tot) for b in range(6)))
    N = 2048; W = 1000; H = 150; hop = (len(m) - N) / W; S = np.stack([abs(np.fft.rfft(m[int(i * hop):int(i * hop) + N] * np.hanning(N))) for i in range(W)], 1); fr = 30 * (14000 / 30) ** (np.arange(H) / H); S = 20 * np.log10(np.stack([S[max(1, int(v * N / r)):int(v * 1.035 * N / r) + 2].max(0) for v in fr]) / N * 4 + 1e-6)[::-1]; g = np.clip((S + 85) / 80, 0, 1); im = np.stack([np.clip(g * 1.8, 0, 1), np.clip(g * 2 - .7, 0, 1), np.clip(np.sin(g * 3.1) * .8, 0, 1)], 2); c = int(a / T * W)
    if c < W: im[:, c] = 1
    rows += [im, np.ones((6, W, 3)) * .5]
im = (np.concatenate(rows) * 255).astype(np.uint8); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{im.shape[1]}x{im.shape[0]}', '-i', '-', f'{d}/look.png'], input=im.tobytes(), check=True)
