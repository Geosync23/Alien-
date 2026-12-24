// Shared render environment: uniforms every world material uses, dynamic lights, scorch map, quality.
import * as THREE from 'three';
import { HALF, WORLD } from '../shared/const.js';
export const QUALITY = {
  low:   { name: 'low',   units: .4, dpr: 1.0,  shadow: 1024, lights: 4, particles: 12000, debris: 1500, props: .45, bloom: true, msaa: 0 },
  med:   { name: 'med',   units: .65, dpr: 1.35, shadow: 2048, lights: 6, particles: 24000, debris: 3000, props: .75, bloom: true, msaa: 0 },
  high:  { name: 'high',  units: 1.,  dpr: 1.6,  shadow: 2048, lights: 8, particles: 48000, debris: 6000, props: 1, bloom: true, msaa: 4 },
  ultra: { name: 'ultra', units: 1.5, dpr: 2.0,  shadow: 4096, lights: 8, particles: 90000, debris: 12000, props: 1, bloom: true, msaa: 4 },
};
export const NLIGHT = 8, NSHIP = 3;
export function createEnv(quality) {
  const white = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); white.needsUpdate = true;
  const u = {
    uTime: { value: 0 }, uAlpha: { value: 0 }, uTickDt: { value: .05 },   // uAlpha 0..1 between prev & curr snapshot
    uSunDir: { value: new THREE.Vector3(-.55, .42, .5).normalize() }, uSunColor: { value: new THREE.Color(2.7, 1.75, 1.0) },
    uSkyColor: { value: new THREE.Color(.24, .32, .5) }, uGroundColor: { value: new THREE.Color(.15, .12, .11) },
    uFogColor: { value: new THREE.Color(.36, .3, .33) }, uFogSun: { value: new THREE.Color(1.15, .6, .3) }, uFogDensity: { value: .00011 },
    uNight: { value: .35 },                                                // 0 day .. 1 night; window/lamps emissive strength
    uCam: { value: new THREE.Vector3() },
    uShadowTex: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 }, uShadowTexel: { value: 1 / 2048 }, uShadowBias: { value: .0008 },
    uLightPos: { value: Array.from({ length: NLIGHT }, () => new THREE.Vector4(0, -1e4, 0, 1)) }, uLightCol: { value: Array.from({ length: NLIGHT }, () => new THREE.Vector3()) },
    uShip: { value: Array.from({ length: NSHIP }, () => new THREE.Vector4(0, 0, 0, 0)) }, // x, yUnderside, z, radius(0=none): giant soft shadow
    uShipGlow: { value: Array.from({ length: NSHIP }, () => new THREE.Vector4(0, 0, 0, 0)) }, // rgb glow light from underside, w unused
    uScorch: { value: white },   // RGBA world map (x,z in [-HALF,HALF] -> uv): R char/soot, G ember heat (decays), B dust/ash
    uWave: { value: new THREE.Vector4(0, 0, -1, 0) }, // blast front: x, z, radius(-1 none), intensity
  };
  const env = { u, quality, white, _l: [],
    // transient light: used by explosions, beams, etc. life<=0 = this frame only
    addLight(x, y, z, radius, r, g, b, life = .25) { if (this._l.length > 220) { let m = 0; for (let i = 1; i < this._l.length; i++) if (this._l[i].p < this._l[m].p) m = i; this._l.splice(m, 1); } this._l.push({ x, y, z, radius, r, g, b, life, t: 0, p: 0 }); },
    updateLights(dt, cam, tx, ty, tz) { const L = this._l; let w = 0; for (const l of L) { const k = l.life > 0 ? Math.max(0, 1 - l.t / l.life) : (l.t > 0 ? 0 : 1); l.t += dt || 1e-4; if (k <= 0) continue; l.k = k * k; const d = Math.hypot(l.x - tx, l.y - ty, l.z - tz); l.p = (l.r + l.g + l.b) * l.k * l.radius / (d + 60); L[w++] = l; } L.length = w; L.sort((a, b) => b.p - a.p);
      for (let i = 0; i < NLIGHT; i++) { const l = i < quality.lights && L[i]; if (l) { u.uLightPos.value[i].set(l.x, l.y, l.z, l.radius); u.uLightCol.value[i].set(l.r * l.k, l.g * l.k, l.b * l.k); } else { u.uLightPos.value[i].set(0, -1e4, 0, 1); u.uLightCol.value[i].set(0, 0, 0); } } },
    // scorch stamps: queued here, rendered by Scorch in the frame loop. r = radius m; char/heat/dust 0..1
    stamps: [], stamp(x, z, r, char, heat = 0, dust = 0) { if (this.stamps.length < 4000) this.stamps.push(x, z, r, char, heat, dust); },
  };
  return env;
}
// GPU scorch map: additive-ish max blend of soft noisy discs into a 2048 RGBA8 target; heat decays with a periodic fade pass.
export class Scorch {
  constructor(renderer, env, size = 2048) { this.r = renderer; this.env = env;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, -1, 1); this.scene = new THREE.Scene(); this.MAX = 512;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * 3), 3); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.MAX * 3), 3); g.setAttribute('aP', this.a); g.setAttribute('aC', this.b);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendEquation: THREE.AddEquation,
      vertexShader: `in vec3 aP; in vec3 aC; out vec2 vU; out vec3 vC; out vec2 vW; void main(){ vU=position.xy; vC=aC; vec2 w=aP.xy+position.xy*aP.z; vW=w; gl_Position=vec4(w/${HALF.toFixed(1)},0.,1.); }`,
      fragmentShader: `in vec2 vU; in vec3 vC; in vec2 vW; out vec4 o; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} void main(){ float d=length(vU)+ (n(vW*.13)-.5)*.5+(n(vW*.41)-.5)*.3; float a=1.-smoothstep(.35,1.,d); o=vec4(vC*a,1.); }` }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
    this.fade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { d: { value: new THREE.Vector3() } }, vertexShader: `void main(){gl_Position=vec4(position.xy,0.,1.);}`, fragmentShader: `uniform vec3 d; out vec4 o; void main(){o=vec4(d,0.);}` }));
    this.fade.frustumCulled = false; this.fs = new THREE.Scene(); this.fs.add(this.fade); this.t = 0; env.u.uScorch.value = this.rt.texture; this.clear(); }
  clear() { const r = this.r, o = r.getRenderTarget(), c = new THREE.Color(); r.getClearColor(c); const a = r.getClearAlpha(); r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.setRenderTarget(o); r.setClearColor(c, a); }
  update(dt) { const s = this.env.stamps, r = this.r; this.t += dt; const doFade = this.t > .5; if (!s.length && !doFade) return; const o = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.rt);
    if (doFade) { this.t = 0; this.fade.material.uniforms.d.value.set(0, 2.01 / 255 * 1.0, 0); r.render(this.fs, this.cam); }
    const n = Math.min(this.MAX, s.length / 6); if (n) { for (let i = 0; i < n; i++) { this.a.setXYZ(i, s[i * 6], s[i * 6 + 1], s[i * 6 + 2]); this.b.setXYZ(i, s[i * 6 + 3], s[i * 6 + 4], s[i * 6 + 5]); } this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.geometry.instanceCount = n; r.render(this.scene, this.cam); s.splice(0, n * 6); }
    r.setRenderTarget(o); r.autoClear = ac; }
}
