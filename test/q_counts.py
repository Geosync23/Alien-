# python3 test/q_counts.py A B preset: triangles, draws, unit hash and counts per picture
import json, sys
a, b = [json.load(open(f'{d}/{sys.argv[3]}-counts.json')) for d in sys.argv[1:3]]
for v in a:
    if v in b: x, y = a[v], b[v]; print(f"{v:14s} hash {'same' if x['simHash'] == y['simHash'] else 'DIFFERS'} tris {x['tris'] / 1e3:.0f}k->{y['tris'] / 1e3:.0f}k ({y['tris'] / x['tris'] * 100 - 100:+.0f}%) draws {x['draws']}->{y['draws']}", [(k, x[k], y.get(k)) for k in x if k not in ('tris', 'draws', 'simHash', 'i.structfar') and x[k] != y.get(k)])
