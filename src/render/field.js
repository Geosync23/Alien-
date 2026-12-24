// CityField: a 512² (8 m) raster of how high the city stands, blurred on the GPU into uFieldTex, kept current as buildings fall.
// World materials read it for sky occlusion (street canyons, courtyards, ruins opening up) and for skyline reflections in glass.
// uFieldTex RGBA16F: r = mean height within ~14 m, g = within ~60 m, b = local maximum, a = ground height. Absolute world heights.
// This is the classic map's version; big maps use WideField (wide.js), which reuses the bookkeeping below through _storage/_raise/_gpu.
// It also turns big events into screen shocks (env.addShock) and total destruction into city haze (env.smokeTarget).
import * as THREE from 'three';
import { HALF, CW, CH, EV, EV_STRIDE } from '../shared/const.js'; import { groundHeight } from '../shared/cityutil.js'; import { buildMassing } from '../structures/massing.js';
const N = HALF / 4, S = HALF * 2 / N, BAND = 160 /* rows per frame */, VS = `out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export class CityField { // N = map / 8 m
 
  constructor(ctx, city) { this.ctx = ctx; this.env = ctx.env; const B = this.B = city.buildings, n = B.count; this.city = city; this._storage();
    this.off = new Uint32Array(n + 1); let t = 0; for (let b = 0; b < n; b++) { this.off[b] = t; t += B.nx[b] * B.nz[b]; } this.off[n] = t; const top = this.top = new Uint8Array(t);
    for (let b = 0; b < n; b++) { const nx = B.nx[b], nz = B.nz[b], w = nx * nz, m = buildMassing(B, b), f = this.off[b]; for (let i = m.length - 1; i >= 0; i--) if (m[i]) { const c = i % w, y = (i / w | 0) + 1; if (y > top[f + c]) top[f + c] = y; }
      this.each(b, (k, c) => { if (top[f + c]) this._raise(k, B.y[b] + top[f + c] * CH, b, c); }); } this._gpu(); }
  _storage() { const h = this.h = new Float32Array(N * N * 2); this.own = new Uint16Array(N * N); this.col = new Uint16Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = (j * N + i) * 2; h[o] = h[o + 1] = Math.max(0, groundHeight(this.city, (i + .5) * S - HALF, (j + .5) * S - HALF)); } }
  _raise(k, y, b, c) { if (y > this.h[k * 2]) { this.h[k * 2] = y; this.own[k] = b + 1; this.col[k] = c; } }
  _gpu() { const h = this.h;
    this.tex = new THREE.DataTexture(h, N, N, THREE.RGFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const M = (fs, u) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: `precision highp float; precision highp int; in vec2 v; layout(location=0) out vec4 o; uniform highp sampler2D t;` + fs });
    this.m1 = M(`void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float s=0.,w=0.,m=0.; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ float k=exp(-float(x*x+y*y)*${(.3 * S * S / 64).toFixed(4)}); float h=texelFetch(t,clamp(c+ivec2(x,y),ivec2(0),ivec2(${N - 1})),0).r; s+=h*k; w+=k; if(abs(x)<2&&abs(y)<2) m=max(m,h); } o=vec4(s/w,0.,m,texelFetch(t,c,0).g); }`, { t: { value: this.tex } });
    this.m2 = M(`void main(){ vec4 c=texture(t,v); float s=c.r,w=1.; for(int i=0;i<20;i++){ float a=float(i)*2.39996,r=sqrt((float(i)+.7)/20.)*${(72 / (HALF * 2)).toFixed(6)}; s+=texture(t,v+vec2(cos(a),sin(a))*r).r; w+=1.; } o=vec4(c.r,s/w,c.b,c.a); }`, { t: { value: null } });
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; this.a = new THREE.WebGLRenderTarget(N, N, o); this.b = new THREE.WebGLRenderTarget(N, N, o); this.m2.uniforms.t.value = this.a.texture;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.dirty = false; this.t = 0; this.stage = 0; this.rc = [N, N, 0, 0]; this.rw = null; this.touched = new Set(); this.pass(this.m1, this.a); this.pass(this.m2, this.b); this.env.u.uFieldTex.value = this.b.texture; this.env.u.uFieldOn.value = 1; this.env.field = this; }
  // visit raster cells under building b: f(rasterIndex, columnIndex)
  each(b, f) { const B = this.B, nx = B.nx[b], nz = B.nz[b], hx = nx * CW / 2, hz = nz * CW / 2, r = Math.hypot(hx, hz), c = Math.cos(B.rot[b]), s = Math.sin(B.rot[b]), x = B.x[b], z = B.z[b]; const i0 = Math.max(0, (x - r + HALF) / S | 0), i1 = Math.min(N - 1, (x + r + HALF) / S | 0), j0 = Math.max(0, (z - r + HALF) / S | 0), j1 = Math.min(N - 1, (z + r + HALF) / S | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = (i + .5) * S - HALF - x, dz = (j + .5) * S - HALF - z, lx = dx * c - dz * s + hx, lz = dx * s + dz * c + hz; if (lx < 0 || lz < 0 || lx >= nx * CW || lz >= nz * CW) continue; f(j * N + i, (lx / CW | 0) + nx * (lz / CW | 0)); } }
  refresh(b) { const f = this.off[b], h = this.h, y = this.B.y[b]; this.each(b, (k, c) => { if (this.own[k] !== b + 1) return; const t = this.top[f + this.col[k]]; h[k * 2] = t ? y + t * CH : h[k * 2 + 1] + 3; const i = k % N, j = (k / N) | 0, q = this.rc; if (i < q[0]) q[0] = i; if (j < q[1]) q[1] = j; if (i > q[2]) q[2] = i; if (j > q[3]) q[3] = j; }); this.dirty = true; }
  heightAt(x, z) { const i = (x + HALF) / S | 0, j = (z + HALF) / S | 0; return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.h[(j * N + i) * 2]; }
  onEvents(ev, n) { const B = this.B, env = this.env; let sh = 0; for (let i = 0; i < n; i++) { const o = i * EV_STRIDE, t = ev[o], x = ev[o + 1], y = ev[o + 2], z = ev[o + 3], a = ev[o + 4], b = ev[o + 5];
    if (t === EV.CELL) { if (!(x < B.count)) continue; const w = B.nx[x] * B.nz[x], c = this.off[x] + y % w, iy = y / w | 0; if (this.top[c] === iy + 1) { this.top[c] = iy; this.touched.add(x); } }
    else if (t === EV.COLLAPSE || t === EV.BUILDING_GONE) { if (!(x < B.count)) continue; const iy = t === EV.COLLAPSE ? y : 0; for (let c = this.off[x]; c < this.off[x + 1]; c++) if (this.top[c] > iy) this.top[c] = iy; this.touched.add(x); }
    else if (t === EV.EXPLOSION) { if (a >= 9 && b !== 5 && sh < 6) { sh++; env.addShock(x, y, z, a * 5, Math.min(1, .25 + a * .02), .35 + a * .018); } }
    else if (t === EV.BLASTWAVE) env.addShock(x, y, z, a, 1.6, b, 1); }
    if (this.touched.size) { for (const b of this.touched) this.refresh(b); this.touched.clear(); } }
  onSnapshot(p, c) { const s = c.stats; if (s && this.env.smokeAuto !== false) this.env.smokeTarget = Math.min(1, Math.sqrt((s.deadFrac || 0) * 2.2)); }
  pass(m, rt, x0 = 0, y0 = 0, x1 = N, y1 = N) { const r = this.ctx.renderer, o = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.quad.material = m; x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(N, x1); y1 = Math.min(N, y1); rt.scissorTest = true; rt.scissor.set(x0, y0, x1 - x0, y1 - y0); r.setRenderTarget(rt); r.render(this.sc, this.cam); r.setRenderTarget(o); r.autoClear = ac; }
  // upload only the changed rectangle of the raster
  upload(x0, y0, x1, y1) { const r = this.ctx.renderer, gl = r.getContext(), t = r.properties.get(this.tex).__webglTexture; if (!t) { this.tex.needsUpdate = true; return; } r.state.bindTexture(gl.TEXTURE_2D, t); const P = r.state.pixelStorei ? (k, v) => r.state.pixelStorei(k, v) : (k, v) => gl.pixelStorei(k, v); P(gl.UNPACK_FLIP_Y_WEBGL, false); P(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); P(gl.UNPACK_ALIGNMENT, 4); P(gl.UNPACK_ROW_LENGTH, N); P(gl.UNPACK_SKIP_PIXELS, x0); P(gl.UNPACK_SKIP_ROWS, y0); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RG, gl.FLOAT, this.h); P(gl.UNPACK_ROW_LENGTH, 0); P(gl.UNPACK_SKIP_PIXELS, 0); P(gl.UNPACK_SKIP_ROWS, 0); }
  // dirty rectangle: upload + small blur in one frame, wide blur in bands over the next ones
  update(dt) { this.t += dt; const W = this.rw; if (W) { const y = this.stage, e = Math.min(W[3], y + BAND); this.pass(this.m2, this.b, W[0], y, W[2], e); if (e >= W[3]) this.rw = null; this.stage = e; return; }
    if (!this.dirty || this.t < .6) return; this.t = 0; this.dirty = false; const q = this.rc, x0 = q[0], y0 = q[1], x1 = q[2] + 1, y1 = q[3] + 1; this.rc = [N, N, 0, 0]; if (x1 <= x0) return; this.upload(x0, y0, x1, y1); this.pass(this.m1, this.a, x0 - 2, y0 - 2, x1 + 2, y1 + 2); const g = Math.ceil(76 / S) + 2; this.rw = [x0 - g, Math.max(0, y0 - g), x1 + g, Math.min(N, y1 + g)]; this.stage = this.rw[1]; }
}
