// CityField: a 512² (8 m) raster of how high the city stands, blurred on the GPU into uFieldTex, kept current as buildings fall.
// World materials read it for sky occlusion (street canyons, courtyards, ruins opening up) and for skyline reflections in glass.
// uFieldTex RGBA16F: r = mean height within ~14 m, g = within ~60 m, b = local maximum, a = ground height. Absolute world heights.
// It also turns big events into screen shocks (env.addShock) and total destruction into city haze (env.smokeTarget).
import * as THREE from 'three';
import { HALF, CW, CH, EV, EV_STRIDE } from '../shared/const.js'; import { groundHeight } from '../shared/cityutil.js'; import { buildMassing } from '../structures/massing.js';
const N = 512, S = HALF * 2 / N, VS = `out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export class CityField {
  constructor(ctx, city) { this.ctx = ctx; this.env = ctx.env; const B = this.B = city.buildings, n = B.count, h = this.h = new Float32Array(N * N * 2), own = this.own = new Uint16Array(N * N), col = this.col = new Uint16Array(N * N); this.city = city;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = (j * N + i) * 2, g = Math.max(0, groundHeight(city, (i + .5) * S - HALF, (j + .5) * S - HALF)); h[o] = h[o + 1] = g; }
    this.off = new Uint32Array(n + 1); let t = 0; for (let b = 0; b < n; b++) { this.off[b] = t; t += B.nx[b] * B.nz[b]; } this.off[n] = t; const top = this.top = new Uint8Array(t);
    for (let b = 0; b < n; b++) { const nx = B.nx[b], nz = B.nz[b], w = nx * nz, m = buildMassing(B, b), f = this.off[b]; for (let i = m.length - 1; i >= 0; i--) if (m[i]) { const c = i % w, y = (i / w | 0) + 1; if (y > top[f + c]) top[f + c] = y; }
      this.each(b, (k, c) => { const y = B.y[b] + top[f + c] * CH; if (top[f + c] && y > h[k * 2]) { h[k * 2] = y; own[k] = b + 1; col[k] = c; } }); }
    this.tex = new THREE.DataTexture(h, N, N, THREE.RGFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const M = (fs, u) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: `precision highp float; precision highp int; in vec2 v; layout(location=0) out vec4 o; uniform highp sampler2D t;` + fs });
    this.m1 = M(`void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float s=0.,w=0.,m=0.; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ float k=exp(-float(x*x+y*y)*.3); float h=texelFetch(t,clamp(c+ivec2(x,y),ivec2(0),ivec2(${N - 1})),0).r; s+=h*k; w+=k; if(abs(x)<2&&abs(y)<2) m=max(m,h); } o=vec4(s/w,0.,m,texelFetch(t,c,0).g); }`, { t: { value: this.tex } });
    this.m2 = M(`void main(){ vec4 c=texture(t,v); float s=c.r,w=1.; for(int i=0;i<20;i++){ float a=float(i)*2.39996,r=sqrt((float(i)+.7)/20.)*${(72 / (HALF * 2)).toFixed(6)}; s+=texture(t,v+vec2(cos(a),sin(a))*r).r; w+=1.; } o=vec4(c.r,s/w,c.b,c.a); }`, { t: { value: null } });
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; this.a = new THREE.WebGLRenderTarget(N, N, o); this.b = new THREE.WebGLRenderTarget(N, N, o); this.m2.uniforms.t.value = this.a.texture;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.dirty = false; this.t = 0; this.stage = 0; this.pass(this.m1, this.a); this.pass(this.m2, this.b); this.env.u.uFieldTex.value = this.b.texture; this.env.u.uFieldOn.value = 1; this.env.field = this; }
  // visit raster cells under building b: f(rasterIndex, columnIndex)
  each(b, f) { const B = this.B, nx = B.nx[b], nz = B.nz[b], hx = nx * CW / 2, hz = nz * CW / 2, r = Math.hypot(hx, hz), c = Math.cos(B.rot[b]), s = Math.sin(B.rot[b]), x = B.x[b], z = B.z[b]; const i0 = Math.max(0, (x - r + HALF) / S | 0), i1 = Math.min(N - 1, (x + r + HALF) / S | 0), j0 = Math.max(0, (z - r + HALF) / S | 0), j1 = Math.min(N - 1, (z + r + HALF) / S | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = (i + .5) * S - HALF - x, dz = (j + .5) * S - HALF - z, lx = dx * c - dz * s + hx, lz = dx * s + dz * c + hz; if (lx < 0 || lz < 0 || lx >= nx * CW || lz >= nz * CW) continue; f(j * N + i, (lx / CW | 0) + nx * (lz / CW | 0)); } }
  refresh(b) { const f = this.off[b], h = this.h, y = this.B.y[b]; this.each(b, (k, c) => { if (this.own[k] !== b + 1) return; const t = this.top[f + this.col[k]]; h[k * 2] = t ? y + t * CH : h[k * 2 + 1] + 3; }); this.dirty = true; }
  heightAt(x, z) { const i = (x + HALF) / S | 0, j = (z + HALF) / S | 0; return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.h[(j * N + i) * 2]; }
  onEvents(ev, n) { const B = this.B, env = this.env; let sh = 0; this.touched ||= new Set(); for (let i = 0; i < n; i++) { const o = i * EV_STRIDE, t = ev[o], x = ev[o + 1], y = ev[o + 2], z = ev[o + 3], a = ev[o + 4], b = ev[o + 5];
    if (t === EV.CELL) { if (!(x < B.count)) continue; const w = B.nx[x] * B.nz[x], c = this.off[x] + y % w, iy = y / w | 0; if (this.top[c] === iy + 1) { this.top[c] = iy; this.touched.add(x); } }
    else if (t === EV.COLLAPSE || t === EV.BUILDING_GONE) { if (!(x < B.count)) continue; const iy = t === EV.COLLAPSE ? y : 0; for (let c = this.off[x]; c < this.off[x + 1]; c++) if (this.top[c] > iy) this.top[c] = iy; this.touched.add(x); }
    else if (t === EV.EXPLOSION) { if (a >= 9 && b !== 5 && sh < 6) { sh++; env.addShock(x, y, z, a * 5, Math.min(1, .25 + a * .02), .35 + a * .018); } }
    else if (t === EV.BLASTWAVE) env.addShock(x, y, z, a, 1.6, b, 1); }
    if (this.touched.size) { for (const b of this.touched) this.refresh(b); this.touched.clear(); } }
  onSnapshot(p, c) { const s = c.stats; if (s && this.env.smokeAuto !== false) this.env.smokeTarget = Math.min(1, Math.sqrt((s.deadFrac || 0) * 2.2)); }
  pass(m, rt) { const r = this.ctx.renderer, o = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.quad.material = m; r.setRenderTarget(rt); r.render(this.sc, this.cam); r.setRenderTarget(o); r.autoClear = ac; }
  update(dt) { this.t += dt; if (this.stage) { this.stage = 0; this.pass(this.m2, this.b); } else if (this.dirty && this.t > .6) { this.t = 0; this.dirty = false; this.tex.needsUpdate = true; this.pass(this.m1, this.a); this.stage = 1; } }
}
