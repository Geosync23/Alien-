/* Frame pacing: a steady display clock, snapshot work spread over the frames between ticks, and a frame-time recorder.
   const pace = new Pacer(E, sim, parts, new Map([[Class, 'label']]));  G.perf = pace.perf
   sim.onSnap = pace.onSnap;               // swaps units at once, queues everything else
   pace.after(name, fn(prev, curr));       // extra per-tick listeners (audio, cinema, ui); each becomes its own small job
   loop: dt = pace.dt(now); sim.advance(dt); pace.run(); E.frame(dt, [upd]); pace.end(cpuMs, tags)
   upd:  pace.update(dt, alpha)            // calls and times part.update()
   Contract for parts (all optional):
     prepare(snap, ms) -> done             // called between ticks with the NEXT snapshot; pack/upload a slice
     onSnapshot(prev, curr)                // swap. Parts with `immediate = true` (and those labelled units, ships, heavy, fx in main.js) get it in the tick frame, others later
     onEvents(ev, n)                       // once per tick with the full batch; order between parts is not guaranteed, all are done before the next tick
     ctx.slice                             // ms each part may spend on deferrable work (rebuilds, uploads) this frame; small on busy frames
   pace.sync = true does everything at once (tests that step the sim by hand). */
import { TICK } from '../shared/const.js';
const NOW = /^(units|ships|heavy|fx)$/, // by explicit label: class names do not survive minifying
   RING = 1800, now_ = () => performance.now();
export const TAG = { TICK: 1, JOBS: 2, PREP: 4, NEAR: 8, FAR: 16, COMPILE: 32, GOV: 64, UPLOAD: 128, STALL: 256 };
const TAGN = Object.keys(TAG);
// frame intervals: ring buffers only, no allocation while recording
class Perf {
  constructor() { this.raw = new Float32Array(RING); this.cpu = new Float32Array(RING); this.tag = new Uint16Array(RING); this.i = 0; this.n = 0; this.sec = new Map(); this.spikes = []; this.t0 = 0; this.tmp = new Float32Array(RING); this.med = 16.7; }
  add(name, ms) { let s = this.sec.get(name); if (!s) this.sec.set(name, s = { f: 0, avg: 0, max: 0 }); s.f += ms; }
  end(raw, cpu, tag) { const i = this.i; this.raw[i] = raw; this.cpu[i] = cpu; this.tag[i] = tag; this.i = (i + 1) % RING; this.n = Math.min(RING, this.n + 1); if (this.i % 60 === 0) this.med = this.pct(this.raw, 120, .5); const spike = this.n > 60 && (raw > this.med * 1.6 + 3 || cpu > 14);
    if (spike) { const top = []; for (const [k, s] of this.sec) if (s.f > .7) top.push(k + ' ' + s.f.toFixed(1)); this.spikes.push({ raw: +raw.toFixed(1), cpu: +cpu.toFixed(1), tags: TAGN.filter(k => tag & TAG[k]).join('+'), top: top.sort((a, b) => b.split(' ').pop() - a.split(' ').pop()).slice(0, 5).join(', ') }); if (this.spikes.length > 60) this.spikes.shift(); }
    for (const s of this.sec.values()) { s.avg += (s.f - s.avg) * .02; s.max = Math.max(s.max * .9995, s.f); s.f = 0; } }
  pct(a, n, p) { n = Math.min(n, this.n); if (!n) return 0; const t = this.tmp.subarray(0, n); for (let k = 0; k < n; k++) t[k] = a[(this.i - 1 - k + RING) % RING]; t.sort(); return t[Math.min(n - 1, n * p | 0)]; }
  reset() { this.n = this.i = 0; this.spikes.length = 0; this.sec.clear(); }
  stats(n = RING) { const f = v => +v.toFixed(1), r = p => f(this.pct(this.raw, n, p)), c = p => f(this.pct(this.cpu, n, p)); return { frames: Math.min(n, this.n), p50: r(.5), p95: r(.95), p99: r(.99), worst: r(1), cpu50: c(.5), cpu95: c(.95), cpu99: c(.99), cpuWorst: c(1) }; }
  // everything worth pasting into a bug report
  report() { const by = {}; for (const s of this.spikes) { const k = s.tags || 'none'; by[k] = (by[k] || 0) + 1; } return { ...this.stats(), spikesByTag: by, spikes: this.spikes.slice(-12), sections: Object.fromEntries([...this.sec].sort((a, b) => b[1].avg - a[1].avg).map(([k, s]) => [k, [+s.avg.toFixed(2), +s.max.toFixed(1)]])) }; }
  // one compact line for the settings panel
  get line() { const s = this.stats(600), l = this.spikes[this.spikes.length - 1]; return `frame ${s.p50} / ${s.p95} / ${s.p99} ms (p50/95/99), worst ${s.worst}, cpu ${s.cpu50} / ${s.cpu99}${l ? `, last spike ${l.raw}: ${l.top || l.tags || 'gpu or browser'}` : ''}`; }
}
export class Pacer {
  constructor(E, sim, parts, labels) { this.nm = new Map(); parts.forEach((o, i) => { let n = 'part' + i; for (const [C, l] of labels || []) if (o instanceof C) n = l; this.nm.set(o, n); }); this.E = E; this.sim = sim; this.parts = parts; this.perf = new Perf(); this.jobs = []; this.jh = 0; this.extra = []; this.sync = false; this.tag = 0; this.last = 0; this.period = 16.667; this.err = 0; this.hist = new Float32Array(48); this.hs = new Float32Array(48); this.hi = 0; this.draw = 6; this.prog = 0; this.onSnap = this.onSnap.bind(this); this.ready = null; this.t0 = 0; this.raw = 0; E.ctx.slice = 2; }
  after(name, fn) { this.extra.push({ name, fn }); }
  // display time step. rAF timestamps wobble although the panel is steady: snap to whole refresh periods and bleed the difference off slowly
  dt(now) { const raw = this.raw = Math.min(250, Math.max(0, now - this.last)); this.last = now; this.t0 = now_(); if (raw <= 0) return 0; if (raw < 60) { this.hist[this.hi++ % 48] = raw; if (this.hi >= 48 && this.hi % 24 === 0) { this.hs.set(this.hist); this.hs.sort(); const q = this.hs[10]; let p = 0; for (const c of [16.667, 11.111, 8.333, 6.944, 33.333]) if (Math.abs(q - c) < c * .07) p = c; this.period = p || q; } }
    const k = Math.max(1, Math.round((raw + this.err) / this.period)); let s = k * this.period; if (raw > 100 || Math.abs(raw - s) > this.period * .5) { this.err = 0; return Math.min(raw, 100) / 1000; } this.err = Math.max(-this.period, Math.min(this.period, this.err + raw - s)); const c = this.err * .06; this.err -= c; return (s + c) / 1000; }
  _job(name, fn, a, b) { this.jobs.push(name, fn, a, b); }
  onSnap(prev, curr) { this.flush(); this.tag |= TAG.TICK; const p = this.parts, P = this.perf; this.ready = null; for (const o of p) { const nm = this.nm.get(o), im = this.sync || o.immediate || NOW.test(nm); if (o.onSnapshot) { if (im) this._time(nm + '.snap', () => o.onSnapshot(prev, curr)); else this._job(nm + '.snap', this._snap, o, curr, prev); } }
    this.prev = prev; this.curr = curr; for (const o of p) if (curr.n && o.onEvents) { const nm = this.nm.get(o); if (this.sync || nm === 'fx' || nm === 'heavy') this._time(nm + '.ev', () => o.onEvents(curr.ev, curr.n)); else this._job(nm + '.ev', this._ev, o, curr); }
    for (const x of this.extra) if (this.sync) x.fn(prev, curr); else this._job(x.name, this._ex, x, curr); }
  _snap = (o, c) => o.onSnapshot(this.prev, c); _ev = (o, c) => o.onEvents(c.ev, c.n); _ex = (x, c) => x.fn(this.prev, c);
  _time(name, f) { const t = now_(); try { f(); } catch (e) { this._err(name, e); } this.perf.add(name, now_() - t); }
  _err(name, e) { this.errs = (this.errs || 0) + 1; if (this.errs < 8) console.error(name + ': ' + (e.stack || e)); }
  _one() { const J = this.jobs, i = this.jh; this.jh += 4; const t = now_(); try { J[i + 1](J[i + 2], J[i + 3]); } catch (e) { this._err(J[i], e); } this.perf.add(J[i], now_() - t); if (this.jh >= J.length) { J.length = 0; this.jh = 0; } }
  flush() { while (this.jobs.length) this._one(); }
  // run queued work. Finishes by ~70 % of the tick, so nothing ever piles onto the next swap; between ticks prepares the next snapshot.
  run() { this.E.busy = !!(this.tag & TAG.TICK) && !this.sync; const s = this.sim, t0 = now_(), ticked = this.tag & TAG.TICK, left = Math.max(1, Math.floor((.75 - s.alpha) * TICK * 1000 / (this.period * Math.max(.25, s.speed || 1)) + 1)), n = (this.jobs.length - this.jh) / 4; if (n) { this.tag |= TAG.JOBS; const must = Math.ceil(n / (left + (ticked ? 1 : 0))), cap = ticked ? 1.2 : 2.5; let k = 0; while (this.jobs.length && (k < (ticked && left > 1 ? 0 : must) || (!ticked && now_() - t0 < cap))) { this._one(); k++; } }
    if (!ticked && !this.sync) { const q = s.queue[0]; if (q && q !== this.ready) { let done = true; const b = Math.max(.6, 2.4 - (now_() - t0)); for (const o of this.parts) if (o.prepare) { const t = now_(); try { if (o.prepare(q, b) === false) done = false; } catch (e) { this._err('prepare', e); } this.perf.add(this.nm.get(o) + '.prepare', now_() - t); } if (done) this.ready = q; this.tag |= TAG.PREP; } }
    const used = now_() - this.t0; this.E.ctx.slice = this.sync ? 6 : Math.max(.4, Math.min(3, Math.min(this.period, 16.7) * .6 - used - this.draw) / 2); }
  update(dt, alpha) { for (const o of this.parts) if (o.update) { const t = now_(); try { o.update(dt, alpha); } catch (e) { this._err(this.nm.get(o) + '.update', e); } this.perf.add(this.nm.get(o), now_() - t); } }
  mark(t) { this.tag |= t; }
  end() { const cpu = now_() - this.t0, E = this.E, pr = E.renderer.info.programs?.length || 0; if (pr !== this.prog) { if (this.prog) this.tag |= TAG.COMPILE; this.prog = pr; } if (E.did & 1) this.tag |= TAG.NEAR; if (E.did & 2) this.tag |= TAG.FAR; if (this.sim.stall) { this.sim.stall = 0; this.tag |= TAG.STALL; } this.draw += ((E.drawMs || 0) - this.draw) * .05; for (const k in E.ms) this.perf.add(k, E.ms[k]); this.perf.end(this.raw, cpu, this.tag); this.tag = 0; return cpu; }
}
