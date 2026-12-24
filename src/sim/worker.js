import { World } from './world.js'; import { EV_STRIDE } from '../shared/const.js';
// 'tick' may bring back a set of used buffers [u, ev, ships, heavy]; they are refilled, so a running battle allocates nothing per tick.
let W; const len = n => Math.ceil(n * 1.5 / 3072) * 3072;
onmessage = e => { const m = e.data; try {
  if (m.t === 'init') { W = new World(m.opt); postMessage({ t: 'ready', city: W.city, caps: W.caps }); }
  else if (m.t === 'cmd') W.command(m.c);
  else if (m.t === 'tick') { W.step(); const n = W.events.n, k = n * EV_STRIDE, b = m.buf; const u = b ? new Float32Array(b[0]) : new Float32Array(W.U.length), sh = b ? new Float32Array(b[2]) : new Float32Array(W.ships.length), hv = b ? new Float32Array(b[3]) : new Float32Array(W.heavy.length); let ev = b ? new Float32Array(b[1]) : null; if (!ev || ev.length < k) ev = new Float32Array(len(Math.max(k, 1))); u.set(W.U); ev.set(W.events.data.subarray(0, k)); sh.set(W.ships); hv.set(W.heavy);
    postMessage({ t: 'snap', u: u.buffer, ev: ev.buffer, n, ships: sh.buffer, heavy: hv.buffer, ops: W.opsNew ? W.ops : null, stats: { ...W.stats }, time: W.time }, [u.buffer, ev.buffer, sh.buffer, hv.buffer]); }
} catch (err) { postMessage({ t: 'err', m: String(err.stack || err) }); } };
