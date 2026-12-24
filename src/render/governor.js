/* Quality governor: keeps frame time inside budget by giving up what the eye misses least, resolution last.
   const gov = new Governor(E, { target: 60, onChange: (level, name) => {} });
   per rAF:   if (gov.skip(now)) return;      // true on frames to drop once it has settled on a steady 30 (never at 60)
              frame(dt); gov.tick(rawSeconds, cpuMs);   // raw rAF interval; cpuMs = main-thread time spent in frame(), optional but useful
   gov.level 0..MAX, gov.label, gov.ms (smoothed frame ms), gov.gpuMs (null when the browser hides GPU timers), gov.text
   gov.enabled=false freezes it; gov.set(level) forces a level; gov.reset() after a scene cut or tab switch.
   It writes: E.dprScale (+E.resize()), E.shadow.nearRate/farRate/setSize, env.lightMax, env.u.uFx, post.rays/noShock/ca and env.lod.
   env.lod.particles (1 .. .35) is a multiplier FX may apply to spawn counts. */
const STEPS = [ // cumulative: each level overrides the fields it names
  { label: 'full', scale: 1, near: 2, far: 10, lights: 8, part: 1, gloss: 1, soft: 1, shadow: 1, rays: 1, extra: 1 },
  { label: 'shadow rate', near: 3, far: 18, lights: 6 }, { label: 'fewer lights', lights: 4, part: .8 }, { label: 'scale .9', scale: .9 }, { label: 'plain gloss', gloss: 0, part: .65 }, { label: 'half shadow map', shadow: .5, far: 24 },
  { label: 'scale .8', scale: .8, rays: 0 }, { label: 'hard shadows', soft: 0, part: .5, lights: 3 }, { label: 'scale .7', scale: .7, extra: 0 }, { label: 'scale .6', scale: .6, near: 4, lights: 2, part: .4 }, { label: 'scale .5', scale: .5, part: .35 }];
export class Governor {
  constructor(E, { target = 60, onChange = null } = {}) { this.E = E; this.target = target; this.base = target; this.onChange = onChange; this.level = 0; this.enabled = true; this.ms = 1000 / target; this.gpuMs = null; this.cpu = 0; this.buf = []; this.wait = 2.5; this.good = 0; this.back = 6; this.lastUp = -1e9; this.t = 0; this.size0 = E.shadow.size; this.half = 0; this.lastRun = 0; this.max = STEPS.length - 1; E.env.lod = { particles: 1 };
    const gl = this.gl = E.renderer.getContext(); this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = []; this.n = 0; if (this.ext) { E.gpuBegin = () => { if (this.on || this.n++ % 8 || this.q.length > 3) return; const q = gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.on = q; }; E.gpuEnd = () => { if (this.on) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.q.push(this.on); this.on = null; } }; } }
  get label() { return STEPS[this.level].label; }
  get text() { return `L${this.level} ${this.label}${this.target < this.base ? ' @30' : ''}${this.gpuMs ? `, gpu ${this.gpuMs.toFixed(1)} ms` : ''}`; }
  _poll() { const gl = this.gl; while (this.q.length && gl.getQueryParameter(this.q[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.q.shift(), bad = gl.getParameter(this.ext.GPU_DISJOINT_EXT), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); if (!bad && v > 0 && v < 400) this.gpuMs = this.gpuMs ? this.gpuMs * .8 + v * .2 : v; } }
  reset() { this.buf.length = 0; this.wait = 1.2; this.good = 0; }
  set(l) { l = Math.max(0, Math.min(this.max, l)); this.level = l; const s = {}; for (let i = 0; i <= l; i++) Object.assign(s, STEPS[i]); const E = this.E, u = E.env.u, P = E.post; E.shadow.nearRate = s.near; E.shadow.farRate = s.far; const sz = Math.max(1024, this.size0 * s.shadow); if (E.shadow.size !== sz) E.shadow.setSize(sz); E.env.lightMax = s.lights; u.uFx.value.x = s.gloss; u.uFx.value.y = s.soft; E.env.lod.particles = s.part; if (P) { P.rays = !!s.rays; P.noShock = !s.extra; P.final.uniforms.ca.value = s.extra ? P.ca0 ??= P.final.uniforms.ca.value : 0; } if (E.dprScale !== s.scale) { E.dprScale = s.scale; E.resize(); } this.onChange?.(l, s.label); this.reset(); }
  skip(now) { if (this.target >= this.base) return false; if (now - this.lastRun < 1000 / this.target - 5) return true; this.lastRun = now; return false; }
  tick(raw, cpuMs = 0) { if (this.ext) this._poll(); const ms = raw * 1000; if (!(ms > 0) || ms > 500) return; this.t += raw; this.ms += (ms - this.ms) * .08; this.cpu += (cpuMs - this.cpu) * .08; if (!this.enabled) return; if (this.wait > 0) { this.wait -= raw; return; } this.buf.push(ms); const need = this.target >= 50 ? 40 : 24; if (this.buf.length < need) return;
    const b = this.buf.slice().sort((x, y) => x - y), p = b[b.length * .75 | 0], budget = 1000 / this.target; this.buf.length = 0; const cpuBound = this.cpu > budget * .8 && !(this.gpuMs > budget * .8);
    if (p > budget * 1.22) { this.good = 0; if (this.t - this.lastUp < 6) this.back = Math.min(240, this.back * 2); // the last step up did not hold: be slower to try again
      if (this.level < (this.target > 30 ? 8 : this.max) && !(cpuBound && this.level >= 5)) this.set(Math.min(this.target > 30 ? 8 : this.max, this.level + (p > budget * 1.9 ? 2 : 1))); else if (this.target > 30) { this.target = 30; this.set(Math.max(0, this.level - 4)); } return; } // resolution would get ugly: a steady 30 with the picture intact beats a stuttering 45
    if (p < budget * 1.08) { this.good += b.reduce((s, x) => s + x, 0) / 1000; const room = this.gpuMs ? this.gpuMs < budget * .62 : true; if (this.good > this.back && room) { this.good = 0; this.lastUp = this.t; if (this.level > 0) this.set(this.level - 1); else if (this.target < this.base && this.cpu < 11 && (!this.gpuMs || this.gpuMs < 12) && this.good30++ > 2) { this.target = this.base; this.good30 = 0; this.reset(); } } } else this.good = 0; }
  good30 = 0;
}
