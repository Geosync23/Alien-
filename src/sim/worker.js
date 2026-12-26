import { World } from './world.js'; import { rehearse } from './rehearse.js'; import { EV_STRIDE } from '../shared/const.js';
// 'tick' may bring back a set of used buffers [u, ev, ships, heavy]; they are refilled, so a running battle allocates nothing per tick.
// After 'ready' the worker has nothing to do for many seconds while the page builds its renderers: it fights a small throwaway battle so that the real one runs compiled code from the start (rehearse.js).
// One step per message round, so commands and ticks always get in between; a phone short of memory skips it.
let R = null, busyAt = 0; const chan = new MessageChannel(), again = () => chan.port2.postMessage(0);
chan.port1.onmessage = () => { if (!R) return; if (performance.now() - busyAt < 12) return setTimeout(again, 12); /* ticks are being asked for: they come first */ const t = performance.now(); try { if (R.next().done) R = null; } catch (e) { R = null; } if (R) setTimeout(again, Math.min(20, performance.now() - t)); /* half the time at rest: shader compilation wants the core too */ };
let W; const len = n => Math.ceil(n * 1.5 / 3072) * 3072;
onmessage = e => { const m = e.data; try {
  if (m.t === 'init') { W = new World(m.opt); postMessage({ t: 'ready', city: W.city, caps: W.caps }); if (m.opt.rehearse !== false && !(self.navigator?.deviceMemory < 4)) { R = rehearse(W.city); setTimeout(again, 50); } }
  else if (m.t === 'cmd') { if (!/^(setup|place|clearPlace|eye)$/.test(m.c?.cmd)) R = null; /* the battle begins: never compete with it */ W.command(m.c); }
  else if (m.t === 'tick') { W.step(); busyAt = performance.now(); const n = W.events.n, k = n * EV_STRIDE, b = m.buf; const u = b ? new Float32Array(b[0]) : new Float32Array(W.U.length), sh = b ? new Float32Array(b[2]) : new Float32Array(W.ships.length), hv = b ? new Float32Array(b[3]) : new Float32Array(W.heavy.length); let ev = b ? new Float32Array(b[1]) : null; if (!ev || ev.length < k) ev = new Float32Array(len(Math.max(k, 1))); u.set(W.U); ev.set(W.events.data.subarray(0, k)); sh.set(W.ships); hv.set(W.heavy);
    const bk = W.disaster.bulk(), tr = [u.buffer, ev.buffer, sh.buffer, hv.buffer]; if (bk) for (const k in bk) if (bk[k]?.data?.buffer) tr.push(bk[k].data.buffer);
    postMessage({ t: 'snap', bulk: bk, u: u.buffer, ev: ev.buffer, n, ships: sh.buffer, heavy: hv.buffer, ops: W.opsNew ? W.ops : null, stats: { ...W.stats }, time: W.time }, tr); }
} catch (err) { postMessage({ t: 'err', m: String(err.stack || err) }); } };
