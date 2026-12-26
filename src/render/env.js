// Shared render environment: uniforms every world material uses, dynamic lights, scorch map, quality.
import * as THREE from 'three';
import { HALF, WORLD, METRO } from '../shared/const.js';
import { noiseTexture } from './noise.js'; import { NQ, NF } from '../disaster/quake/motion.js';
// id = the preset the player picked; name = the detail tier that tables across the renderer are keyed by (low, med, high, ultra). The two lightest presets share the low tier
// and cut further through their own numbers. `units` is only the DEFAULT army size of a preset: the player may choose army size separately (ARMY, main.js).
export const PRESETS_ORDER = ['min', 'vlow', 'low', 'med', 'high', 'ultra'];
export const ARMY = { small: .25, standard: .4, large: .65, huge: 1, extreme: 1.5 };
export const QUALITY = {
  min:   { name: 'low',   lite: 2, soft: 5, dyn: .85, units: .4, dpr: .75, out: 1,  shadow: 768,  lights: 2, particles: 6000,  debris: 700,  props: .25, bloom: true, msaa: 0, lod: .5 },
  vlow:  { name: 'low',   lite: 1, soft: 8, dyn: .8, units: .4, dpr: .95, out: 1.1, shadow: 1024, lights: 3, particles: 9000,  debris: 1000, props: .35, bloom: true, msaa: 0, lod: .72 },
  low:   { name: 'low',   soft: 11, units: .4, dpr: 1.15,  shadow: 1024, lights: 4, particles: 12000, debris: 1500, props: .45, bloom: true, msaa: 0 },
  med:   { name: 'med',   units: .65, dpr: 1.7, shadow: 2048, lights: 6, particles: 24000, debris: 3000, props: .75, bloom: true, msaa: 0 },
  high:  { name: 'high',  units: 1.,  dpr: 1.6,  shadow: 2048, lights: 8, particles: 48000, debris: 6000, props: 1, bloom: true, msaa: 4 },
  ultra: { name: 'ultra', units: 1.5, dpr: 2.0,  shadow: 4096, lights: 8, particles: 90000, debris: 12000, props: 1, bloom: true, msaa: 4 },
};
for (const k in QUALITY) { QUALITY[k].id = k; QUALITY[k].lod ??= 1; } // lod: extra multiplier on detail distances
// lite: cheaper material shaders, compiled in (1 or 2, see LITE in material.js); out: pixel ratio of the canvas when it is finer than the picture (the final pass upscales with clean edges);
// soft: value of env.fill from which smoke is drawn at half size (softfx.js); fill counts smoke hidden behind buildings too, 16 is about 2.5 visible layers; dyn: lowest burst render scale of the governor
export const NLIGHT = 8, NSHIP = 3, NSHOCK = 4, NDET = 20;
export function createEnv(quality) {
  const white = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); white.needsUpdate = true;
  const u = {
    uTime: { value: 0 }, uAlpha: { value: 0 }, uTickDt: { value: .05 },   // uAlpha 0..1 between prev & curr snapshot
    uSunDir: { value: new THREE.Vector3(-.6, .47, .46).normalize() }, uSunColor: { value: new THREE.Color(3.7, 2.3, 1.3) },
    uSkyColor: { value: new THREE.Color(.27, .38, .6) }, uGroundColor: { value: new THREE.Color(.19, .16, .14) },
    uFogColor: { value: new THREE.Color(.31, .34, .42) }, uFogSun: { value: new THREE.Color(1.2, .66, .34) }, uFogDensity: { value: .00008 },
    uNight: { value: .35 },                                                // 0 day .. 1 night; window/lamps emissive strength
    uCam: { value: new THREE.Vector3() },
    uShadowTex: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 }, uShadowTexel: { value: 1 / 2048 }, uShadowBias: { value: .0008 },
    uLightPos: { value: Array.from({ length: NLIGHT }, () => new THREE.Vector4(0, -1e4, 0, 1)) }, uLightCol: { value: Array.from({ length: NLIGHT }, () => new THREE.Vector3()) },
    uShip: { value: Array.from({ length: NSHIP }, () => new THREE.Vector4(0, 0, 0, 0)) }, // x, yUnderside, z, radius(0=none): giant soft shadow
    uShipGlow: { value: Array.from({ length: NSHIP }, () => new THREE.Vector4(0, 0, 0, 0)) }, // rgb glow light from underside, w unused
    uScorch: { value: METRO ? null : white }, uScorchXf: { value: new THREE.Vector4(0, 0, 0, 0) }, uFieldXf: { value: new THREE.Vector4(0, 0, 0, 0) }, // Xf: see wide.js
      // RGBA world map (x,z in [-HALF,HALF] -> uv): R char/soot, G ember heat (decays), B dust/ash
    // --- set by render/* (additive; all neutral until their owner exists)
    uDetTex: { value: null }, uDetOn: { value: 0 }, uDetLo: { value: Array.from({ length: NDET }, () => new THREE.Vector4(1, 1, 1, .5)) }, uDetHi: { value: Array.from({ length: NDET }, () => new THREE.Vector4(1, 1, 1, 1)) }, // TextureLibrary
    uFieldTex: { value: METRO ? null : white }, uFieldOn: { value: 0 },                   // CityField: city height raster (sky occlusion, skyline reflections)
    uShadowTex2: { value: null }, uShadowMat2: { value: new THREE.Matrix4() }, uShadowInfo: { value: new THREE.Vector4(.1, 1, .0004, .0004) }, uShadowOn2: { value: 0 }, // far cascade; info = world texel near, far, bias near, far
    uNoiseTex: { value: noiseTexture() }, uCloudTex: { value: white }, uCloud: { value: new THREE.Vector4(0, 0, 1 / 5200, 0) },  // cloud map offset.xy, scale 1/m, shadow strength
    uCloudCover: { value: .5 }, uSmoke: { value: new THREE.Vector4(.3, .26, .23, 0) },  // smoke haze rgb, density per metre at ground
    uLightN: { value: 0 }, uLightMap: { value: white }, uLightMapXf: { value: new THREE.Vector4(0, 0, 1, 0) }, // centre xz, 1/width, on
    uPix: { value: .001 },                                                 // world size of a pixel per metre of distance
    uFx: { value: new THREE.Vector4(1, 1, 0, 0) },                         // x glossy skyline/cloud reflections, y soft shadow filter: governor switches
    uPart: { value: 0 }, /* 0 all particles, 1 only smoke, 2 only sparks and flashes, 3 and 4 the same with flames counted as sparks: see softfx.js */
    uDis0: { value: new THREE.Vector4() }, uDis1: { value: new THREE.Vector4() }, uDis2: { value: new THREE.Vector4() }, // disaster mode, all 0 in battle. 0: burst point, reach of its heat (0 = off). 1: radius without power, charred sides, glow of heated sides, wet. 2: x ash on the ground
    uFlood: { value: new THREE.Vector4() }, // tsunami: x how far the sea has gone out, m (the bed is drawn that deep), y strength of mud below the flood mark, which the scorch map carries in alpha (1 = never flooded, 80 m of height to 0)
    uWave: { value: new THREE.Vector4(0, 0, -1, 0) }, // blast front: x, z, radius(-1 none), intensity
  };
  /* disaster mode (disaster/nuke/cloud.js): the burst as a lamp (xyz, w = distance of half light, 0 = off) and its colour; two mushroom clouds as shade: A foot xyz + stem radius, B middle of the head + radius, C half height, density of head, of stem */ u.uBurst = { value: new THREE.Vector4(0, 0, 0, 0) }; u.uBurstC = { value: new THREE.Vector3() }; for (const k of ['uPlumeA', 'uPlumeB', 'uPlumeC']) u[k] = { value: [new THREE.Vector4(), new THREE.Vector4()] };
  /* earthquake (disaster/quake/motion.js), uQn 0 = none: nothing of it is computed */ { const V = n => ({ value: Array.from({ length: n }, () => new THREE.Vector4()) }); Object.assign(u, { uQn: { value: 0 }, uQA: V(NQ), uQB: V(NQ), uQC: V(NQ), uQF: V(NF), uQG: V(NF), uQS: { value: new THREE.Vector2() }, uQT: { value: white }, uQP: { value: new THREE.Vector4(0, 0, 1, 0) }, uQL: { value: new THREE.Vector2() } }); }
  const env = { u, quality, white, _l: [],
    // transient light: used by explosions, beams, etc. life<=0 = this frame only
    addLight(x, y, z, radius, r, g, b, life = .25) { if (this._l.length > 420) { let m = 0; for (let i = 1; i < this._l.length; i++) if (this._l[i].p < this._l[m].p) m = i; this._l.splice(m, 1); } this._l.push({ x, y, z, radius, r, g, b, life, t: 0, p: 0 }); },
    updateLights(dt, cam, tx, ty, tz) { const L = this._l; let w = 0; for (const l of L) { const k = l.life > 0 ? Math.max(0, 1 - l.t / l.life) : (l.t > 0 ? 0 : 1); l.t += dt || 1e-4; if (k <= 0) continue; l.k = k * k; const d = Math.hypot(l.x - tx, l.y - ty, l.z - tz); l.p = (l.r + l.g + l.b) * l.k * l.radius / (d + 60); L[w++] = l; } L.length = w; L.sort((a, b) => b.p - a.p);
      const N = Math.min(quality.lights, this.lightMax ?? 99); this.nReal = Math.min(N, L.length); u.uLightN.value = this.nReal; for (let i = 0; i < NLIGHT; i++) { const l = i < N && L[i]; if (l) { u.uLightPos.value[i].set(l.x, l.y, l.z, l.radius); u.uLightCol.value[i].set(l.r * l.k, l.g * l.k, l.b * l.k); } else { u.uLightPos.value[i].set(0, -1e4, 0, 1); u.uLightCol.value[i].set(0, 0, 0); } } },
    // screen-space refraction shock: an expanding pressure shell at a world position. radius = final radius m, strength 0..2, life s. kind 1 = ground blast ring (uses blastRadius timing)
    shocks: [], addShock(x, y, z, radius, strength = 1, life = .6, kind = 0) { if (this.shocks.length > 40) this.shocks.shift(); this.shocks.push({ x, y, z, radius, strength, life, kind, t: 0 }); },
    fill: 0, /* full-screen layers of smoke and fire in view, estimated by FX every frame */ smokeTarget: 0, smoke: 0, // 0..1 smoke-filled city; the CityField drives it from destruction unless env.smokeAuto === false
    lod: { particles: 1 }, // governor hints for FX
    exposure: 1, // eye adaptation, driven by engine.js
    // once per frame: derived uniforms (clouds, smoke). Works with any preset main.js writes into u.
    tick() { const t = u.uTime.value, dt = Math.min(1, Math.max(0, t - (this._t ?? t))); this._t = t; const k = 1 - Math.exp(-dt * .5); this.smoke += (this.smokeTarget - this.smoke) * k; const sk = u.uSkyColor.value, sun = u.uSunColor.value, fc = u.uFogColor.value, day = Math.min(1, (sun.r + sun.g + sun.b) / 4), over = Math.min(1, Math.max(0, (sk.r - .32) / .14)); // a bright grey sky means overcast
      u.uCloudCover.value = .44 + .4 * over; u.uCloud.value.set((t * 7 / 5200) % 1, (t * 3.1 / 5200) % 1, 1 / 5200, (over > .5 ? .22 : .55) * Math.min(1, day * 1.4)); const l = (fc.r + fc.g + fc.b) / 3; u.uSmoke.value.set((l * 1.06 + fc.r) * .42, (l * .93 + fc.g) * .42, (l * .84 + fc.b) * .42, .00125 * this.smoke); },
    // scorch stamps: queued here, rendered by Scorch in the frame loop. r = radius m; char/heat/dust 0..1
    stamps: [], stamp(x, z, r, char, heat = 0, dust = 0) { if (this.stamps.length < 4000) this.stamps.push(x, z, r, char, heat, dust); },
  };
  return env;
}
// GPU scorch map: additive-ish max blend of soft noisy discs into a 2048 RGBA8 target; heat decays with a periodic fade pass.
export class Scorch {
  constructor(renderer, env, size = 2048) { // classic only; big maps use WideScorch (wide.js)
    this.r = renderer; this.env = env;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, -1, 1); this.scene = new THREE.Scene(); this.MAX = 512;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * 3), 3); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * 3), 3); g.setAttribute('aP', this.a); g.setAttribute('aC', this.b);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendEquation: THREE.AddEquation,
      vertexShader: `in vec3 aP; in vec3 aC; out vec2 vU; out vec3 vC; out vec2 vW; void main(){ vU=position.xy; vC=aC; vec2 w=aP.xy+position.xy*aP.z; vW=w; gl_Position=vec4(w/${HALF.toFixed(1)},0.,1.); }`,
      fragmentShader: `in vec2 vU; in vec3 vC; in vec2 vW; out vec4 o; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} void main(){ float d=length(vU)+ (n(vW*.13)-.5)*.5+(n(vW*.41)-.5)*.3; float a=1.-smoothstep(.35,1.,d); o=vec4(vC*a,0.); }` }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
    this.fade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { d: { value: new THREE.Vector3() } }, vertexShader: `void main(){gl_Position=vec4(position.xy,0.,1.);}`, fragmentShader: `uniform vec3 d; out vec4 o; void main(){o=vec4(d,0.);}` }));
    this.fade.frustumCulled = false; this.fs = new THREE.Scene(); this.fs.add(this.fade); this.t = 0; this.G = 4; this.hot = new Float32Array(this.G * this.G); this.age = new Float32Array(this.G * this.G); this.tile = 0; this.sz = size; env.u.uScorch.value = this.rt.texture; this.clear(); }
  clear() { const r = this.r, o = r.getRenderTarget(), c = new THREE.Color(); r.getClearColor(c); const a = r.getClearAlpha(); r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.setRenderTarget(o); r.setClearColor(c, a); }
  // one of 16 tiles cools per step, and only if something in it still glows: the cost is flat instead of a full-map pass every half second
  update(dt) { const s = this.env.stamps, r = this.r, G = this.G, S = this.sz / G; this.t += dt; for (let i = 0; i < G * G; i++) if (this.hot[i] > 0) { this.hot[i] -= dt; this.age[i] += dt; } let tl = -1; for (let k = 0; k < G * G; k++) { this.tile = (this.tile + 1) % (G * G); if (this.age[this.tile] > .5) { tl = this.tile; break; } } if (!s.length && tl < 0) return; const o = r.getRenderTarget(), ac = r.autoClear, rt = this.rt; r.autoClear = false;
    if (tl >= 0) { const lv = Math.max(1, Math.round(this.age[tl] * 4)); this.age[tl] = 0; rt.scissorTest = true; rt.scissor.set(tl % G * S, (tl / G | 0) * S, S, S); r.setRenderTarget(rt); this.fade.material.uniforms.d.value.set(0, (lv + .01) / 255, 0); r.render(this.fs, this.cam); rt.scissorTest = false; }
    const n = Math.min(this.MAX, s.length / 6); if (n) { r.setRenderTarget(rt); for (let i = 0; i < n; i++) { const x = s[i * 6], z = s[i * 6 + 1], R = s[i * 6 + 2]; this.a.setXYZ(i, x, z, R); this.b.setXYZ(i, s[i * 6 + 3], s[i * 6 + 4], s[i * 6 + 5]); if (s[i * 6 + 4] > 0) { const k = G / (HALF * 2), c = v => Math.max(0, Math.min(G - 1, Math.floor((v + HALF) * k))); for (let j = c(z - R); j <= c(z + R); j++) for (let q = c(x - R); q <= c(x + R); q++) this.hot[j * G + q] = 66; } } for (const q of [this.a, this.b]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 3); q.needsUpdate = true; } this.mesh.geometry.instanceCount = n; r.render(this.scene, this.cam); const m = s.length - n * 6; for (let i = 0; i < m; i++) s[i] = s[i + n * 6]; s.length = m; }
    r.setRenderTarget(o); r.autoClear = ac; }
}
