# Parity gate, part 2: python3 test/q_diff.py BASE_DIR NEW_DIR OUT_DIR [prefix]. Per picture: SSIM (at normal viewing size, 900 px wide), mean and 99.5 % difference, worst 24 px block,
# counts that dropped, and a sheet (before | after | difference x6). Thresholds only sort pictures for looking at; the verdict is by eye.
import sys, os, json, numpy as np
from PIL import Image
A, B, O = sys.argv[1:4]; pre = sys.argv[4] if len(sys.argv) > 4 else ''; os.makedirs(O, exist_ok=True)
def box(a, r=4):
    k = 2 * r + 1; c = np.pad(a, ((r + 1, r), (r + 1, r)), 'edge').cumsum(0).cumsum(1); return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / k / k
def ssim(a, b):
    m, n = box(a), box(b); va, vb, c = box(a * a) - m * m, box(b * b) - n * n, box(a * b) - m * n; return ((2 * m * n + 6.5) * (2 * c + 58.5)) / ((m * m + n * n + 6.5) * (va + vb + 58.5))
rows = []
for f in sorted(os.listdir(A)):
    if not f.endswith('.png') or not f.startswith(pre) or not os.path.exists(f'{B}/{f}'): continue
    a, b = [Image.open(f'{d}/{f}').convert('RGB') for d in (A, B)]; W = 900; H = round(a.height * W / a.width); a, b = [np.asarray(x.resize((W, H), Image.LANCZOS), float) for x in (a, b)]
    la, lb = a @ [.299, .587, .114], b @ [.299, .587, .114]; s = ssim(la, lb); d = np.abs(a - b).max(2); h, w = H // 24 * 24, W // 24 * 24; bl = d[:h, :w].reshape(h // 24, 24, w // 24, 24).mean((1, 3)); wi = np.unravel_index(bl.argmax(), bl.shape)
    rows.append((s.mean(), f, d.mean(), np.percentile(d, 99.5), bl.max(), wi[1] * 24, wi[0] * 24, (lb - la).mean())); heat = np.clip(d * 6, 0, 255); im = np.concatenate([a, b, np.stack([heat, heat * .5, 255 - heat], 2) * (heat[..., None] > 8)], 0); Image.fromarray(np.clip(im, 0, 255).astype('uint8')).save(f'{O}/{f[:-4]}.jpg', quality=88)
for r in sorted(rows): print(f'{r[1]:28s} ssim {r[0]:.4f}  mean {r[2]:.2f}  p99.5 {r[3]:.0f}  worst block {r[4]:.0f} at {r[5]},{r[6]}  brightness {r[7]:+.2f}')
for f in sorted(os.listdir(A)):
    if f.endswith('counts.json') and f.startswith(pre) and os.path.exists(f'{B}/{f}'):
        a, b = [json.load(open(f'{d}/{f}')) for d in (A, B)]
        for v in a:
            if v not in b: continue
            if a[v]['simHash'] != b[v]['simHash']: print('SIM DIFFERS', f, v)
            x = [f"{k} {a[v][k]}->{b[v].get(k, 0)}" for k in a[v] if k != 'simHash' and (a[v][k] or 0) != (b[v].get(k) or 0)]; 
            if x: print('counts', f.split('-')[0], v, '; '.join(x))
