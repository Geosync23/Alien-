// CityRenderer: ground + streets + water + backdrop (ground.js), props (proprender.js), bridges/metro/highway (spans.js).
import { EV, EV_STRIDE, CH } from '../shared/const.js'; import { Ground } from './ground.js'; import { PropRenderer } from './proprender.js'; import { Spans } from './spans.js'; import { RuralRenderer } from './rural/render.js';
export class CityRenderer {
  constructor(ctx, city, caps) { this.ctx = ctx; this.city = city; this.ground = new Ground(ctx, city); this.props = new PropRenderer(ctx, city, this.ground); this.spans = new Spans(ctx, city, this.ground, this.props); this.rural = city.rural ? new RuralRenderer(ctx, city, this.ground, this.props) : null; }
  // the same, spread over frames: `breathe()` resolves on the next one. Yields only where a slice already took a while
  static async create(ctx, city, caps, breathe) { const o = Object.create(CityRenderer.prototype); let t = performance.now(); const run = async g => { for (const _ of g) if (performance.now() - t > 9) { await breathe?.(); t = performance.now(); } }; o.ctx = ctx; o.city = city;
    o.ground = new Ground(ctx, city, true); await run(o.ground._init(ctx, city)); o.props = new PropRenderer(ctx, city, o.ground, true); await run(o.props._init(ctx, city, o.ground)); o.spans = new Spans(ctx, city, o.ground, o.props, true); await run(o.spans._init(ctx, city, o.ground, o.props)); await breathe?.(); o.rural = city.rural ? new RuralRenderer(ctx, city, o.ground, o.props) : null; return o; }
  onSnapshot(prev, curr) { }
  onEvents(ev, n) { this.rural?.onEvents(ev, n); const B = this.city.buildings, P = this.props; for (let i = 0; i < n; i++) { const o = i * EV_STRIDE, x = ev[o + 1], y = ev[o + 2], z = ev[o + 3], a = ev[o + 4], b = ev[o + 5]; switch (ev[o]) {
    case EV.CRATER: this.ground.crater(x, y, z, a, b); P.crush(x, z, a * 1.05); break;
    case EV.EXPLOSION: if (a > 2.5) { P.explode(x, y, z, a); this.spans.explode(x, y, z, a); } break;
    case EV.COLLAPSE: if (x < B.count) { const h = Math.max(0, B.ny[x] - y) * CH; P.footprint(x, 3 + Math.min(16, h * .13)); if (z === 1) { const d = Math.min(120, h * .7), L = Math.hypot(a, b) || 1, w = Math.max(B.nx[x], B.nz[x]) * 3.5; for (let k = w; k < d; k += w) P.crush(B.x[x] + a / L * k, B.z[x] + b / L * k, w * .9); } } break;
    case EV.BUILDING_GONE: if (x < B.count) P.footprint(x, 6); break;
    case EV.SEG_BREAK: this.spans.breakSeg(x | 0); break;
    case EV.BLASTWAVE: P.wave(x, y, z, a, b, ev[o + 6] || 1); this.spans.wave(x, y, z, a, b, ev[o + 6] || 1); break;
    case EV.ORBITAL: break; } } }
  update(dt, alpha) { const cam = this.ctx.camera; this.ground.update(cam); this.props.update(dt, cam); this.spans.update(dt, cam); this.rural?.update(dt, cam); } }
export { PropRenderer, Ground, Spans };
