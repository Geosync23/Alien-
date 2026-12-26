// Earthquake: every law of the ground motion, shared by the simulation (JS) and the shaders of the world (GLSL, spliced in by render/material.js). No THREE, no DOM. Units: metres on the map, seconds, g.
// The map stands for a larger region: one metre of map counts as STRETCH metres of ground where shaking fades with distance, and waves run as much slower, so that they can be watched crossing the city.
import { HALF } from '../../shared/const.js';
export const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, v) => { v = cl((v - a) / (b - a)); return v * v * (3 - 2 * v); };
export const STRETCH = cl(24000 / HALF, 3.6, 8), VR = 150 + HALF * .03, VS = VR * 1.3, VP = VR * 2.3; // Rayleigh, S and P waves: true ratios 3.1 : 3.5 : 6.1 km/s, P a little faster here so that the warning is felt
export const NQ = 3, NF = 2; // shocks and faults the shaders know at a time
/* Peak ground acceleration on firm soil: Boore, Joyner & Fumal 1997, ln A = -.242 + .527 (M - 6) - .778 ln r - .371 ln(Vs / 1396), r = hypot(distance to the fault, 5.57 km), Vs = 420 m/s. The depth is added to r at half weight, growth above M 8 is damped (saturation). */
const nearOf = depth => Math.hypot(5.57, .45 * depth);
export function pgaAt(mag, depth, dist) { const m = mag < 8 ? mag : 8 + (mag - 8) * .6, r = Math.hypot(dist * STRETCH / 1000, nearOf(depth)); return Math.exp(-.242 + .527 * (m - 6) - .778 * Math.log(r) + .4456); }
/** distance on the map (from the fault) at which the peak falls below g; for the rings of the interface */ export function rangeOfShake(mag, g, depth = 10) { const m = mag < 8 ? mag : 8 + (mag - 8) * .6, r = Math.exp((-.242 + .527 * (m - 6) + .4456 - Math.log(g)) / .778), n = nearOf(depth); return r <= n ? 0 : Math.sqrt(r * r - n * n) * 1000 / STRETCH; }
/** modified Mercalli intensity from g: Wald et al. 1999, 3.66 log10(cm/s2) - 1.66 */ export const mmi = g => g < .0012 ? 1 : cl(3.66 * Math.log10(g * 981) - 1.66, 1, 12);
/* Wells & Coppersmith 1994, all slip types: length of the surface rupture log L[km] = -3.22 + .69 M, largest offset log D[m] = -5.46 + .82 M. Shown a little larger than life when small. Below M 6.3 or deeper than 22 km nothing reaches the surface. */
export const faultHalf = mag => cl(Math.pow(10, -3.22 + .69 * mag) * 500 / STRETCH, 60, HALF * 2.4);
export const slipOf = (mag, depth) => mag < 6.3 || depth > 22 ? 0 : Math.min(9, 1.3 * Math.pow(10, .8 * (-5.46 + .82 * mag)) + .3);
/* A shock: { no, x, z, t0 (clock of the P wave at the epicentre), mag, depth, f, dur, dx, dz (strike), L (half length of the fault on the map) } */
export const gapOf = q => cl(.9 + .22 * q.depth, 1.6, 6);
export const arrP = (q, d) => d / VP, arrS = (q, d) => gapOf(q) + d / VS, arrR = (q, d) => gapOf(q) + .8 + d / VR;
/** envelope of strong shaking, a seconds after the S wave: build-up, plateau with surges, decay */
export function env(a, dur) { if (a <= 0) return 0; const r = cl(.16 * dur, .7, 7), p = r + .5 * dur; return (a < r ? a / r : a < p ? 1 : Math.exp(-(a - p) / (.24 * dur + .5))) * (.86 + .14 * Math.sin(a * 1.1) * Math.sin(a * .43 + 1)); }
export const life = q => arrR(q, HALF * 2.4) + q.dur * 2.1 + 4; // after that the shock is over everywhere
/** how strongly a building or other swinging thing of natural frequency fn (Hz) answers shaking of frequency f: a damped oscillator, 14 % damping because real shaking is never one pure tone; plus the broad-band share every quake has */
export function answer(f, fn) { const r = f / fn, a = 1 / Math.sqrt((1 - r * r) ** 2 + .08 * r * r); const b = 1.4 / fn; return Math.hypot(band(f) * a, .3 / Math.max(1, b * b * .6)); }
export const band = f => cl(Math.pow(f / 1.4, .3), .62, 1.08); // slow motion carries less acceleration at the same magnitude
/** soft ground (0..1: fill, river banks, shore) amplifies, slow motion most */ export const softGain = (soft, f) => 1 + soft * (.85 - .55 * ss(.6, 3, f));
export function faultDist(q, x, z) { const rx = x - q.x, rz = z - q.z, u = rx * q.dx + rz * q.dz, v = rz * q.dx - rx * q.dz; return Math.hypot(Math.max(0, Math.abs(u) - q.L), v); }
/** acceleration (g) at a place now, firm ground. t = clock */ export function shakeAt(q, x, z, t) { const a = t - q.t0; if (a <= 0) return 0; const d = Math.hypot(x - q.x, z - q.z), p = a - d / VP; if (p <= 0) return 0; const e = Math.max(env(a - arrS(q, d), q.dur), .13 * Math.min(1, p * 3) * Math.exp(-p / (gapOf(q) + d / VS))); return e < .003 ? 0 : e * pgaAt(q.mag, q.depth, faultDist(q, x, z)); }
// ---- the fault on the ground: a wavering line. u along the strike from the epicentre, wig = its sideways offset
export const wig = (u, s) => 15 * Math.sin(u * .0097 + s) + 7 * Math.sin(u * .031 + s * 2.3) + 2.5 * Math.sin(u * .083 + s * 4.1);
export const slipShape = (u, L) => { const k = u / L; return k * k >= 1 ? 0 : Math.sqrt(1 - k * k); };
export const ruptAt = (F, u) => F.t0 + Math.abs(u) / (VS * .8); // clock when it tears open there
/** permanent offset of the ground; F: {x, z, dx, dz, L, slip, lift, seed, t0} */
export function faultMove(F, x, z, t, o) { const rx = x - F.x, rz = z - F.z, u = rx * F.dx + rz * F.dz, v = rz * F.dx - rx * F.dz - wig(u, F.seed), s = slipShape(u, F.L) * ss(0, 1.2, t - ruptAt(F, u)), a = Math.abs(v), k = (v > 0 ? 1 : -1) * F.slip * .5 * s * Math.exp(-a / 700); o.x += F.dx * k; o.z += F.dz * k; o.y += F.lift * s * (v > 0 ? Math.exp(-a / 170) : -.35 * Math.exp(-a / 90)); return o; }
/** visible roll of the ground: slope and height of the surface wave, larger than life */ export const rollK = f => 6.2832 / cl(210 / f, 120, 600), rollS = (g, f) => .1 * Math.min(1.5, g * 1.7) * Math.min(1, 1.8 / f);
// ---- the same for vertex shaders. uQn: 0 = no earthquake, nothing is computed. uQA: x, z, age, peak g at the source (0 = slot off). uQB: frequency, dur, gap, 1/m of the fading. uQC: strike xz, half length of the fault.
// uQF/uQG: fault xz, strike | half length, slip, lift, age; uQS seeds. uQT: per building lean x, z (m per m), sinking m, 1 = has none of its own swing any more
const n = v => v.toFixed(4);
/** lean: with the per-building texture; only for the materials of buildings, every other one is spared the sampler */ export const quakeVert = lean => `uniform int uQn; uniform vec4 uQA[${NQ}],uQB[${NQ}],uQC[${NQ}],uQF[${NF}],uQG[${NF}]; uniform vec2 uQS; ${lean ? 'uniform highp sampler2D uQT;' : ''}
float q_env(float a,float D){ if(a<=0.) return 0.; float r=clamp(.16*D,.7,7.),p=r+.5*D; return (a<r?a/r:a<p?1.:exp(-(a-p)/(.24*D+.5)))*(.86+.14*sin(a*1.1)*sin(a*.43+1.)); }
void quake(inout vec3 w,inout vec3 nn,vec3 an,vec4 sw){ bool own=an.y>-9e3; vec2 P=own?an.xz:w.xz; float eye=distance(uCam,w),near=mix(.1,1.,smoothstep(50.,420.,eye))*(1.+1.5*smoothstep(700.,3600.,eye)); /* calm round the lens, larger than life from high above */ vec3 d=vec3(0.); vec2 sl=vec2(0.);
 for(int i=0;i<${NQ};i++){ vec4 Q=uQA[i]; if(Q.w<=0.) continue; vec4 B=uQB[i],C=uQC[i]; vec2 rl=P-Q.xy; float r=length(rl); vec2 e=rl/max(r,1.); float ap=Q.z-r/${n(VP)}; if(ap<=0.) continue; float as=Q.z-B.z-r/${n(VS)},ar=Q.z-B.z-.8-r/${n(VR)}; float fx=length(vec2(max(abs(dot(rl,C.xy))-C.z,0.),rl.y*C.x-rl.x*C.y))*B.w; float g=Q.w*exp(-.389*log(1.+fx*fx)); float Es=q_env(as,B.y),Er=q_env(ar,B.y),Ep=.13*min(1.,ap*3.)*exp(-ap/(B.z+r/${n(VS)}));
  float f=B.x,k=6.2832/clamp(210./f,120.,600.),ph=6.2832*min(f,3.5)*Q.z-k*r,s=.1*min(1.5,g*1.7)*min(1.,1.8/f)*Er*near,A=s/k; d.y+=A*sin(ph); d.xz+=e*A*.6*cos(ph); sl+=e*s*cos(ph); /* the roll of the surface wave */
  float jf=6.2832*max(f,2.2),j=(.03+.09*min(g*2.,1.))*max(Es,Ep*2.); d.xz+=vec2(-e.y,e.x)*j*sin(jf*as+r*.02); d.y+=j*.6*sin(jf*1.31*ap+r*.03);
  if(sw.y>0.){ float H=max(sw.y,5.),h=clamp(sw.x/H,0.,1.1),hs=fract(sw.z*.61803),fb=35./H*(.86+.28*hs),q=f/fb,R=1./sqrt((1.-q*q)*(1.-q*q)+.08*q*q),lim=.05*H; float Um=min(g*R*9.81/(39.5*fb*fb)*2.2+.05,lim),Uf=min(g*.55*9.81/(39.5*fb*fb)*2.2,lim*.45); float as2=max(as,0.),pb=hs*6.2832; float u=Es*(Um*sin(6.2832*f*as2+pb)*pow(h,1.3)+Uf*.35*sin(6.2832*fb*3.1*as2+h*2.)*sin(4.2*h))+Uf*min(1.,as2*.5)*exp(-max(as2-B.y*.6,0.)*fb*.3)*sin(6.2832*fb*as2+pb*2.)*pow(h,1.3)*step(0.,as); float a=(fract(sw.z*.3719)-.5)*1.6; vec2 dr=vec2(e.x*cos(a)-e.y*sin(a),e.x*sin(a)+e.y*cos(a)); d.xz+=dr*u*mix(.45,1.,smoothstep(30.,300.,distance(uCam,w))); d.y-=u*u/H*.5*h; }
  else if(sw.x>0.){ float u=min(sw.x,30.)*.03*min(g*2.,1.4)*max(Es,Ep); d.xz+=u*vec2(sin(jf*.8*as+P.x*.7),cos(jf*.71*as+P.y*.9)); } }
 for(int i=0;i<${NF};i++){ vec4 F=uQF[i],G=uQG[i]; if(G.y<=0.) continue; vec2 rl=P-F.xy; float u=dot(rl,F.zw); if(abs(u)>=G.x) continue; float sd=uQS[i],v=rl.y*F.z-rl.x*F.w-(15.*sin(u*.0097+sd)+7.*sin(u*.031+sd*2.3)+2.5*sin(u*.083+sd*4.1)),s=sqrt(1.-u*u/(G.x*G.x))*smoothstep(0.,1.2,G.w-abs(u)/${n(VS * .8)}),a=abs(v); d.xz+=F.zw*(v>0.?.5:-.5)*G.y*s*exp(-a/700.); d.y+=G.z*s*(v>0.?exp(-a/170.):-.35*exp(-a/90.)); }
{ float y0=own?an.y:w.y; d.y=y0>0.?max(d.y,min(0.,.5-y0)):min(d.y,max(0.,-.5-y0)); } /* land never dips under the water line, the sea bed never comes up */
 ${lean ? `if(sw.z>0.){ int b=int(sw.z-.5); vec4 T=texelFetch(uQT,ivec2(b&255,b>>8),0); d.xz+=T.xy*sw.x; d.y-=T.z+dot(T.xy,clamp(w.xz-P,-40.,40.)); }` : ''}
 w+=d; nn.xz-=sl*(2.2+2.8*smoothstep(500.,3000.,eye))*max(nn.y,0.); nn=normalize(nn); }`;
// ---- power: blocks of the city go dark one by one, others flicker. uQP: centre, reach, share dark at the centre. uQL: flicker 0..1, radius of the front
export const QUAKE_FRAG = `uniform int uQn; uniform vec4 uQP; uniform vec2 uQL; float q_power(vec2 p){ vec2 c=floor((p+60.*sin(p.yx*.0061))/390.); float h=hash21(c*1.7+3.),D=distance(p,uQP.xy); if(h<uQP.w*smoothstep(uQP.z*1.3,uQP.z*.35,D)) return .03; if(uQL.x<=0.||D>uQL.y) return 1.; return 1.-.85*step(1.-.5*uQL.x,hash21(c+floor(uTime*(7.+6.*h))*.37)); }`;
export const POWERED = /^(structures|structfar|ground|prop|landmark|landmark-glass|span|superstructure|quay|sprawl)$/; // materials whose lamps hang on the grid
/** records from the simulation to the page: [type, id (-1 = momentary), six numbers] */ export const REC = { LEAN: 1, DUST: 2, SPARK: 3, MAIN: 4, BOIL: 5, CRACK: 6 };
