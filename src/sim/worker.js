import { World } from './world.js'; import { EV_STRIDE } from '../shared/const.js';
let W; const pool = [];
onmessage = e => { const m = e.data; try {
  if (m.t === 'init') { W = new World(m.opt); postMessage({ t: 'ready', city: W.city, caps: W.caps }); }
  else if (m.t === 'cmd') W.command(m.c);
  else if (m.t === 'tick') { if (m.buf) pool.push(m.buf); W.step(); const b = pool.pop(); const u = b ? new Float32Array(b) : new Float32Array(W.U.length); u.set(W.U); const ev = W.events.data.slice(0, W.events.n * EV_STRIDE); postMessage({ t: 'snap', u: u.buffer, ev: ev.buffer, n: W.events.n, ships: W.ships.slice(), heavy: W.heavy.slice(), ops: W.opsNew ? W.ops : null, stats: { ...W.stats }, time: W.time }, [u.buffer, ev.buffer]); }
} catch (err) { postMessage({ t: 'err', m: String(err.stack || err) }); } };
