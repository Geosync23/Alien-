/* Shared by the ground effects of a burst: the laws of physics.js baked into one small texture per burst, and the GLSL that reads it.
   Every shader asks the same three questions at a place: when does the front get here, how hard does it hit, how much heat fell here. */
import * as THREE from 'three'; import { HALF, METRO, WORLD } from '../../shared/const.js'; import { overpressure, heatAt, ignition, pushTime } from './physics.js'; import { FOG_GLSL } from '../../render/material.js'; import { NLIGHT } from '../../render/env.js'; import { terrGLSL } from '../../fx/terrainTex.js';
export const NB = 3, NT = 256, RM = HALF * 3.2; // bursts at a time, table length, longest distance in it
export class BurstTable {
  constructor() { this.a = new Float32Array(NT * NB * 4); const t = this.tex = new THREE.DataTexture(this.a, NT, NB, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; }
  // x arrival s, y peak psi, z heat in units of ignition, w seconds of outward push. Index = sqrt(distance / RM)
  bake(k, b) { const A = this.a, ig = ignition(b.W); for (let i = 0; i < NT; i++) { const s = i / (NT - 1), r = s * s * RM, p = overpressure(r, b.W, b.hob), o = (k * NT + i) * 4; A[o] = b.arrival(r); A[o + 1] = p; A[o + 2] = Math.min(50, heatAt(r, b.W, b.hob) / ig); A[o + 3] = pushTime(p, b.W); } this.tex.needsUpdate = true; } }
const FIELD = METRO ? `uniform highp sampler2DArray uFieldTex; uniform vec4 uFieldXf; vec4 fieldAt(vec2 p){ vec2 q=p-uFieldXf.xy,d=abs(q); return max(d.x,d.y)<uFieldXf.w?textureLod(uFieldTex,vec3(q/4096.+.5,uFieldXf.z),0.):textureLod(uFieldTex,vec3(p/${WORLD.toFixed(1)}+.5,0.),0.); }` : `uniform highp sampler2D uFieldTex; vec4 fieldAt(vec2 p){ return textureLod(uFieldTex,p/${WORLD.toFixed(1)}+.5,0.); }`;
// vertex-side helpers. uB: x, z, clock age, energy kt (0 = none). uBi: front radius, soil in the ball 0..1, fireball radius, height of the burst point
export const headGLSL = city => `precision highp float; precision highp int; uniform int uPart; uniform float uT,uVT,uPx,uResY,uNight; uniform vec4 uB[${NB}],uBi[${NB}],uStorm; uniform vec3 uSunColor,uSkyColor; uniform vec2 uDW; uniform highp sampler2D uBT; uniform sampler2D uGrid; uniform vec4 uLightPos[${NLIGHT}]; uniform vec3 uLightCol[${NLIGHT}]; uniform int uLightN;
${FOG_GLSL} ${terrGLSL(city)} ${FIELD}
float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec4 bt(int k,float r){ float s=sqrt(clamp(r/${RM.toFixed(1)},0.,1.))*${(NT - 1.01).toFixed(2)}; int i=int(s); return mix(texelFetch(uBT,ivec2(i,k),0),texelFetch(uBT,ivec2(i+1,k),0),s-float(i)); }
vec2 gridAt(vec2 p){ vec2 q=p/${WORLD.toFixed(1)}+.5; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return vec2(0.); vec2 g=textureLod(uGrid,q,0.).rg; return vec2(g.r*g.r,g.g); }
float windOf(float p){ return 16.52*p/sqrt(1.+.0583*p); }
void lamps(vec3 c,float rad,inout vec3 a){ for(int i=0;i<${NLIGHT};i++){ if(i>=uLightN) break; vec3 l=uLightPos[i].xyz-c; float r=uLightPos[i].w+rad,d2=dot(l,l); if(d2<r*r){ float k=1.-d2/(r*r); a+=uLightCol[i]*k*k*.2; } } }
const vec4 OUT=vec4(2.,2.,2.,1.);
// dust in the air at distance r, a seconds after the front came by: fresh wall behind the front, then what hangs in the streets. s = how much the place had to give
float dustOf(vec4 v,float a,float W,out float s){ s=smoothstep(.8,7.,v.y); if(a<=0.) return 0.; float c=pow(max(W,.1)*.05,.3333); /* it needs some seconds to rise: first one sees the buildings go */ return s*smoothstep(.2,5.+3.*c,a)*(.30*exp(-a/(9.+8.*c))+.42*exp(-a/((34.+70.*s)*clamp(c,.45,1.6)))); }`;
/** the same in JS, for the camera */
export function dustAt(p, a, W) { let s = Math.max(0, Math.min(1, (p - .8) / 6.2)); s = s * s * (3 - 2 * s); if (a <= 0) return 0; const c = Math.cbrt(Math.max(W, .1) * .05); { const u = Math.max(0, Math.min(1, (a - .2) / (4.8 + 3 * c))); s *= u * u * (3 - 2 * u); } return s * (.30 * Math.exp(-a / (9 + 8 * c)) + .42 * Math.exp(-a / ((34 + 70 * s) * Math.max(.45, Math.min(1.6, c))))); }
