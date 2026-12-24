// CityRenderer: ground + streets + water + backdrop (ground.js), props (proprender.js), bridges/metro/highway (spans.js).
import { EV, EV_STRIDE, CH } from '../shared/const.js'; import { Ground } from './ground.js'; import { PropRenderer } from './proprender.js'; import { Spans } from './spans.js'; import { RuralRenderer } from './rural/render.js';
export class CityRenderer {
  constructor(ctx, city, caps) { this.ctx = ctx; this.city = city; this.ground = new Ground(ctx, city); this.props = new PropRenderer(ctx, city, this.ground); this.spans = new Spans(ctx, city, this.ground, this.props); this.rural = city.rural ? new RuralRenderer(ctx, city, this.ground, this.props) : null; }
  // the same, spread over frames: `breathe()` resolves on the next one. Yields only where a slice already took a while
  static async create(ctx, city, caps, breathe) { const o = Object.create(CityRenderer.prototype); let t = performance.now(); const run = async g => { for (const _ of g) if (performance.now() - t > 9) { await breathe?.(); t = performance.now(); } }; o.ctx = ctx; o.city = city;
    o.ground = new Ground(ctx, city, true); await run(o.ground._init(ctx, city)); o.props = new PropRenderer(ctx, city, o.ground, true); await run(o.props._init(ctx, city, o.ground)); o.spans = new Spans(ctx, city, o.ground, o.props, true); await run(o.spans._init(ctx, city, o.ground, o.props)); await breathe?.(); o.rural = city.rural ? new RuralRenderer(ctx, city, o.ground, o.props) : null; return o; }
  onSnapshot(prev, curr) { }
  // Events are copied into a queue and worked off in update() within ctx.slice, nearest and biggest first. Blast waves only register themselves, so they start at once
  onEvents(ev, n) { if (this.stat) this.stat.ev += n; const Q = this.q || (this.q = []), F = this.qf || (this.qf = []), c = this.ctx.camera.position, B = this.city.buildings, now = performance.now(); for (let i = 0; i < n; i++) { const o = i * EV_STRIDE, t = ev[o]; if (t === EV.BLASTWAVE) { this._one(ev.slice(o, o + EV_STRIDE)); continue; } let x = ev[o + 1], z = ev[o + 3], size = ev[o + 4];
      if (t === EV.EXPLOSION) { if (size <= 2.5) continue; } else if (t === EV.COLLAPSE || t === EV.BUILDING_GONE) { const b = x | 0; if (b >= B.count) continue; x = B.x[b]; z = B.z[b]; size = 20 + B.ny[b]; } else if (t === EV.SEG_BREAK) { const g = x | 0, S = this.city.segs; x = S.x[g]; z = S.z[g]; size = 60; } else if (t !== EV.CRATER && t !== EV.ORBITAL) continue;
      const e = F.pop() || { d: new Float32Array(EV_STRIDE), p: 0, t: 0 }; for (let k = 0; k < EV_STRIDE; k++) e.d[k] = ev[o + k]; e.p = (size + 4) / (40 + Math.hypot(x - c.x, z - c.z)); e.t = now; Q.push(e); this.qs = true; } }
  _drain() { const Q = this.q; if (!Q || !Q.length) return; const t0 = performance.now(); if (this.qs) { this.qs = false; for (const e of Q) if (t0 - e.t > 500) e.p += 1e3; /* nothing waits for long */ Q.sort((a, b) => a.p - b.p); } const ms = Math.max(.4, this.ctx.slice ?? 2) * (Q.length > 150 ? 2 : 1); let e; do { e = Q.pop(); this._one(e.d); this.qf.push(e); } while (Q.length && performance.now() - t0 < ms); if (this.stat) { const d = performance.now() - t0; if (d > this.stat.worst) { this.stat.worst = d; this.stat.type = e.d[0]; } this.stat.n = Math.max(this.stat.n, Q.length); } }
  _one(ev) { this.rural?.onEvents(ev, 1); const B = this.city.buildings, P = this.props, x = ev[1], y = ev[2], z = ev[3], a = ev[4], b = ev[5]; switch (ev[0]) {
    case EV.CRATER: this.ground.crater(x, y, z, a, b); P.crush(x, z, a * 1.05); break;
    case EV.EXPLOSION: if (a > 2.5) { P.explode(x, y, z, a); this.spans.explode(x, y, z, a); } break;
    case EV.COLLAPSE: if (x < B.count) { const h = Math.max(0, B.ny[x] - y) * CH; P.footprint(x, 3 + Math.min(16, h * .13)); if (z === 1) { const d = Math.min(120, h * .7), L = Math.hypot(a, b) || 1, w = Math.max(B.nx[x], B.nz[x]) * 3.5; for (let k = w; k < d; k += w) P.crush(B.x[x] + a / L * k, B.z[x] + b / L * k, w * .9); } } break;
    case EV.BUILDING_GONE: if (x < B.count) P.footprint(x, 6); break;
    case EV.SEG_BREAK: this.spans.breakSeg(x | 0); break;
    case EV.BLASTWAVE: P.wave(x, y, z, a, b, ev[6] || 1); this.spans.wave(x, y, z, a, b, ev[6] || 1); break;
    case EV.ORBITAL: break; } }
  update(dt, alpha) { const cam = this.ctx.camera; this._drain(); this.ground.update(cam); this.props.update(dt, cam); this.spans.update(dt, cam); this.rural?.update(dt, cam); } }
export { PropRenderer, Ground, Spans };
