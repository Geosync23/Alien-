// Shape of the mushroom cloud: numbers from the clock (JS, `shapeAt`) and the distance field, noise and density built on them (GLSL, `SHAPE_GLSL`).
// Metres above ground zero, y up. All sizes come from physics.js; nothing here keeps its own time. No THREE: node may import it.
import { cloudTopAt, cloudRadiusAt, cloudBaseAt, stemShare, fireballRadius, windAt } from './physics.js';
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); }, mix = (a, b, k) => a + (b - a) * k;
/** seconds until the ball has rolled up into a ring */ export const rollTime = W => 6 * Math.pow(W / 20, .3);
/** seconds until the inside stops glowing: about a minute for 1 Mt [2.10] */ export const coolTime = W => 58 * Math.pow(W / 1000, .36);
/** seconds of drift: a cloud leans while it rises and later moves off slowly (true wind would carry it off the map in ten minutes) */ export const driftTime = t => 130 * (1 - Math.exp(-t / 190)) + .06 * t;
/** fills o with everything the shaders and the scene light need */
export function shapeAt(o, b, t, wind) { const { W, hob } = b, T = o.T = cloudTopAt(t, W, hob), Rh = o.Rh = cloudRadiusAt(t, W, hob); let B = cloudBaseAt(t, W, hob); const f = fireballRadius(t, W, hob), tf = o.tf = rollTime(W), ro = o.ro = ss(.12, 1.7, t / tf);
  B = Math.min(B, T - .55 * Rh * (1 - ro)); { const m = Rh * mix(2, 1.42, ro); if (T - B > m) B = T - m; } /* a cap is wider than it is tall */ const hh = o.hh = Math.max((T - B) / 2, f * .6); o.yc = T - hh; o.B = T - 2 * hh; const anvil = o.anvil = cl((Rh / hh - 1.35) / 1.6) * ss(9000, 14000, T);
  o.rx = mix(Rh, Math.min(Rh * .5, hh * 1.02), ro); o.Rm = Math.max(1, Rh - o.rx); o.ry = hh * mix(1, mix(.74, .4, anvil), ro); o.yt = o.yc - hh * mix(0, mix(.16, -.02, anvil), ro); const mr = o.mr = Math.min(o.rx, o.ry);
  /* stem: dust drawn up from the ground. A burst that touches the ground has it at once; after an air burst it sets out later and catches up with the head */
  const lag = tf * mix(1.15, .1, b.dirt), st = Math.max(0, t - lag), up = 1 - Math.exp(-Math.pow(st / (tf * mix(2.6, .9, b.dirt)), 1.25)); o.stemTop = Math.max(1, (o.B + hh * .55) * up); o.rs = Math.max(2, Math.min(Rh * stemShare(W), T * .115) * mix(.62, 1, b.dirt) * (.35 + .65 * up) * (1 - .25 * ss(600, 3000, t))); o.stem = ss(0, .25, up) * mix(cl(1.25 - hob / (650 * Math.cbrt(W))) * .8, 1, b.dirt);
  o.skirt = o.rs * mix(1.3, 1.75, 1 - Math.exp(-st / (tf * 5))) * (1 - .4 * ss(12, 40, t / tf)); o.rough = ss(.03, .75, t / tf);
  const k = t / tf; o.phi = 3.4 * (1 - Math.exp(-k / 5)) + 1.9 * (1 - Math.exp(-k / 40)) + t * .0012; o.lift = T * .75 + 7 * Math.pow(t + 1, .8); o.twist = .5 * Math.log1p(k * .4);
  const c = t / coolTime(W); o.cool = c; o.heat = t < tf * .15 ? 1.9 : 1.9 * Math.exp(-1.3 * (c - tf * .15 / coolTime(W))); o.crust = ss(.06, 1, c); o.age = ss(.5, 2.4, c);
  o.fade = 1 - .985 * ss(1000, 4200, t); o.erode = .5 * ss(700, 4000, t); o.soft = mix(1, 3.2, ss(300, 3000, t));
  /* thin smooth veils of ice above the head and a bell round the stem, while it still climbs through moist layers */ o.veil = ss(25, 60, W) * ss(1.2, 3, k) * (1 - ss(7, 16, k)) * (1 - .55 * b.dirt);
  /* after some minutes the dust near the ground has been drawn up or has settled: the foot of the stem thins out */ o.clear = .88 * ss(14, 45, k);
  const d = driftTime(t) * cl(Math.sqrt(T / 9000), .4, 1); o.dx = wind[0] * d; o.dz = wind[1] * d; const wt = windAt(T); o.tx = o.dx * wt; o.tz = o.dz * wt; o.t = t; return o; }
/** sideways offset of the axis at height y */ export const leanAt = (o, y) => windAt(y) * ss(0, o.T * .5, y);
export const SHAPE_GLSL = `
uniform sampler3D uN; uniform vec4 uH,uT,uS,uK,uD,uM,uL;
// uH: yc, half height, radius, roll 0..1 | uT: ring radius, tube rx, ry, y | uS: stem radius, top, density, skirt radius | uK: top, roughness, lift, roll angle | uD: drift xz, density, erosion | uM: heat, dirt, age, veil | uL: 1/noise length head, stem; twist; softness
float smn(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
vec2 rot2(vec2 a,float w){ float c=cos(w),s=sin(w); return vec2(a.x*c-a.y*s,a.x*s+a.y*c); }
float ell(vec2 p,vec2 r){ float a=length(p/r),b=length(p/(r*r)); return a<.05?-min(r.x,r.y):a*(a-1.)/b; }
vec2 lean(float y){ return uD.xy*(1.+4.5*clamp(y*1e-4,0.,1.))*smoothstep(0.,uK.x*.5,y); }
// distance to the smooth body. amp = size of the billows there, ws = 0 head .. 1 stem, core = 1 in the middle of the ring, up = 0 underside .. 1 top
float body(vec3 p,out float amp,out float ws,out float core,out float up){ float rho=length(p.xz), dy=p.y-uH.x, mr=min(uT.y,uT.z);
 vec2 a=vec2(rho-uT.x,p.y-uT.w)/uT.yz; float la=length(a), tube=ell(vec2(rho-uT.x,p.y-uT.w),uT.yz); float dome=ell(vec2(rho,dy),vec2(uH.z*mix(1.,.84,uH.w),uH.y*(dy>0.?1.:mix(1.,.42,uH.w)))); float head=smn(tube,dome,mr*.35);
 float y=max(p.y,0.), sr=uS.x*(.74+.16*sin(y/uS.x*.5+1.)*exp(-y/uK.x*2.)+.9*clamp(uS.w/uS.x-1.1,0.,1.)*exp(-y/(uS.x*.8))+1.15*smoothstep(uH.x-uH.y*1.8,uH.x,y)); sr*=1.-.7*smoothstep(uS.y-uS.x*2.5,uS.y,y); float stem=max((rho-sr)*.92,(p.y-uS.y)*.8); float sk=length(vec2(max(0.,rho-uS.w+uS.x*.3),p.y))-uS.x*.3; stem=smn(stem,sk,uS.x*.35); if(uS.z<.01) stem=1e6;
 core=exp(-la*la*2.4); up=clamp(dy/uH.y*.5+.5,0.,1.); ws=smoothstep(-.18,.18,(head-stem)/(uS.x+mr*.15)); amp=mix(mr*.58,uS.x*.62*(.4+.6*smoothstep(0.,uS.x*.9,y)),ws)*uK.y; return smn(head,stem,uS.x*.55); }
// two places in the noise volume and their mix: the ring turns as a solid tube (up in the middle, down outside), so the pattern never winds up; the axis and the stem stream upwards
void places(vec3 p,float ws,out vec3 q0,out vec3 q1,out float w){ float rho=max(length(p.xz),1.); vec2 dr=p.xz/rho, a=rot2(vec2(rho-uT.x,p.y-uT.w)/uT.yz,uK.w)*uT.yz; q0=vec3(dr*(uT.x+uT.y*.9*uH.w+a.x),a.y).xzy*uL.x; vec3 mid=vec3(p.x,p.y-uT.w-uK.w*uT.z*.55,p.z)*uL.x+.37; float s=smoothstep(.0,.62,rho/(uT.x+uT.y*.25)); vec3 st=vec3(rot2(p.xz,uL.z*6.283),(p.y-uK.z)*.62).xzy*uL.y; if(ws>.5){ q1=st; w=smoothstep(.5,.8,ws); } else { q1=mid; w=1.-s; w*=1.-smoothstep(.3,.5,ws); if(ws>.3&&w<.02){ q1=st; } } }
float bil1(vec3 q,float lod){ float n=texture(uN,q).r*.64+texture(uN,q*2.63+vec3(.31,.17,.53)).g*.3; float f=.037; if(lod<1.) f=mix(texture(uN,q*6.9+vec3(.71,.37,.13)).g*.075,f,smoothstep(.55,1.,lod)); if(lod<.4) f+=(texture(uN,q*17.3).g-.5)*.03*smoothstep(.4,.2,lod); return n+f; }
float bil(vec3 q0,vec3 q1,float w,float lod){ if(w<.02) return bil1(q0,lod); if(w>.98) return bil1(q1,lod); float a=bil1(q0,lod),b=bil1(q1,lod); return .5+(mix(a,b,w)-.5)/sqrt(w*w+(1.-w)*(1.-w)); }
vec3 warp(vec3 p){ vec3 k=texture(uN,p*uL.x*.21+.5).bab-.5; return p+k*vec3(1.,.55,1.)*min(uT.y,uT.z)*.8*uK.y*smoothstep(0.,uH.x*.8,p.y); }
float unlump(float n){ return (n-.52-uD.w)*2.1; }
`;
/** same numbers into the uniforms of SHAPE_GLSL */
export function shapeUniforms(u, o, b) { u.uH.value.set(o.yc, o.hh, o.Rh, o.ro); u.uT.value.set(o.Rm, o.rx, o.ry, o.yt); u.uS.value.set(o.rs, o.stemTop, o.stem, o.skirt); u.uK.value.set(o.T, o.rough, o.lift, o.phi); u.uD.value.set(o.dx, o.dz, o.fade, o.erode); u.uM.value.set(o.heat, b.dirt, o.age, o.veil); u.uL.value.set(1 / (o.mr * 2.9), 1 / (o.rs * 3.4), o.twist, o.soft); }
