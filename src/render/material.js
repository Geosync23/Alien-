// One lighting model for everything in the world. All opaque world geometry should use makeWorldMaterial().
import * as THREE from 'three';
import { HALF, METRO } from '../shared/const.js';
import { NLIGHT, NSHIP } from './env.js';
import { DETAIL_GLSL } from './textures.js'; import { quakeVert, QUAKE_FRAG, POWERED } from '../disaster/quake/motion.js';
// noiseL, fbmL: the same when the pixel covers f units of p. Detail finer than the pixel only flickers, its average costs no read
const NOISE_L = `float noiseL(vec2 p,float f){ float k=smoothstep(1.3,.65,f); return k<=0.?.5:mix(.5,noise2(p),k); }
float fbmL(vec2 p,float f){ float s=noiseL(p,f)*.5+noiseL(p*2.03+7.1,f*2.03)*.27; if(f<.63) return s+(noiseL(p*4.1+3.7,f*4.1)*.15+noiseL(p*8.3,f*8.3)*.08); return s+.115; }
`;
export const NOISE_GLSL = `
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash21(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return noise2(p)*.5+noise2(p*2.03+7.1)*.27+noise2(p*4.1+3.7)*.15+noise2(p*8.3)*.08;}
` + NOISE_L;
// Same functions, but value noise is one bilinear read of a 256² white-noise texture. Used by every world fragment shader.
export const NOISE_TEX_GLSL = NOISE_GLSL.slice(0, NOISE_GLSL.indexOf('float noise2(')) + `uniform highp sampler2D uNoiseTex;
float noise2(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(uNoiseTex,(mod(i,256.)+f+.5)/256.,0.).r; }
#ifdef LITE /* min and vlow: two octaves with the same average and spread */
float fbm2(vec2 p){return noise2(p)*.56+noise2(p*2.7+7.1)*.44;}
#else
float fbm2(vec2 p){return noise2(p)*.5+noise2(p*2.03+7.1)*.27+noise2(p*4.1+3.7)*.15+noise2(p*8.3)*.08;}
#endif
` + NOISE_L;
export const ENV_PARS = `
${METRO ? '#define METRO 1' : ''}
uniform float uPix,uTime,uNight,uFogDensity,uShadowOn,uShadowOn2,uShadowTexel,uShadowBias,uFieldOn,uCloudCover; uniform vec3 uSunDir,uSunColor,uSkyColor,uGroundColor,uFogColor,uFogSun,uCam; uniform int uLightN;
uniform mat4 uShadowMat,uShadowMat2; uniform highp sampler2DShadow uShadowTex; uniform highp sampler2DShadow uShadowTex2; uniform vec4 uShadowInfo,uCloud,uSmoke,uLightMapXf,uFx; uniform vec4 uLightPos[${NLIGHT}]; uniform vec3 uLightCol[${NLIGHT}]; uniform vec4 uShip[${NSHIP}]; uniform vec4 uShipGlow[${NSHIP}]; ${METRO ? 'uniform vec4 uFieldXf,uScorchXf; uniform highp sampler2DArray uFieldTex; uniform mediump sampler2DArray uScorch;' : 'uniform sampler2D uScorch; uniform highp sampler2D uFieldTex;'} uniform highp sampler2D uLightMap; uniform sampler2D uCloudTex; uniform vec4 uFlood,uWave,uDis0,uDis1,uDis2; uniform vec4 uBurst,uPlumeA[2],uPlumeB[2],uPlumeC[2]; uniform vec3 uBurstC;
`;
// Height fog (exact integral along the ray), warm scattering toward the sun, plus a low smoke layer that thickens as the city burns.
const FOG_FN = `
float e_hf(float a, float b, float k){ a=max(a,0.)*k; b=max(b,0.)*k; float d=b-a; return abs(d)<.01?exp(-a):(exp(-a)-exp(-b))/d; }
vec4 fogAt(vec3 w){ vec3 d=w-uCam; float L=length(d); vec3 r=d/max(L,1e-3); float m=max(dot(r,uSunDir),0.); ${METRO ? 'float e_x=max(0.,L-1200.)*.00017*e_hf(uCam.y,w.y,.0018);' : ''} float t=${METRO ? 'e_x+' : ''}max(0.,L-40.)*uFogDensity*(.3+1.05*e_hf(uCam.y,w.y,.0024)), k=max(0.,L-25.)*uSmoke.w*e_hf(uCam.y,w.y,.0062); vec3 sc=mix(uFogColor,uFogSun,m*m*m*m*m*.75), sm=uSmoke.rgb*(.75+.9*m*m*m); return vec4(mix(sc,sm,k/(t+k+1e-5)),1.-exp(-t-k)); }
`;
export const LIGHT_GLSL = `
#ifdef LITE
#define LITE_N(a,b) b
#else
#define LITE_N(a,b) a
#endif
bool e_fine=true; // false when a pixel covers more than about a metre: one shadow tap is enough there
struct Surface{ vec3 albedo; vec3 emissive; vec3 normal; float rough; float metal; float ao; float alpha; float scorch; };
float shipShade(vec3 w){ float s=1.; for(int i=0;i<${NSHIP};i++){ vec4 h=uShip[i]; if(h.w<=0.||w.y>h.y) continue; // project along the sun onto the hull plane
  float k=(h.y-w.y)/max(uSunDir.y,.15); vec2 q=w.xz+uSunDir.xz*k-h.xz; float d=length(q); s*=mix(.12,1.,smoothstep(h.w*.9,h.w*1.12,d)); } return s; }
float shipSky(vec3 w){ float s=1.; for(int i=0;i<${NSHIP};i++){ vec4 h=uShip[i]; if(h.w<=0.||w.y>h.y) continue; float d=length(w.xz-h.xz); s*=mix(.5,1.,smoothstep(h.w*.4,h.w*1.9,d)); } return s; }
// beyond both cascades (metro): march the city height raster toward the sun. Four reads, covers the whole map.
vec4 e_field(vec2 p){ ${METRO ? `vec2 q=p-uFieldXf.xy, d=abs(q); return max(d.x,d.y)<uFieldXf.w?textureLod(uFieldTex,vec3(q/4096.+.5,uFieldXf.z),0.):textureLod(uFieldTex,vec3(p/${(HALF * 2).toFixed(1)}+.5,0.),0.);` : `return texture(uFieldTex,p/${(HALF * 2).toFixed(1)}+.5);`} }
float e_farSun(vec3 w){
#ifdef METRO
 if(uFieldOn<.5) return 1.; vec2 d=normalize(uSunDir.xz+1e-4); float tn=uSunDir.y/max(length(uSunDir.xz),.05),s=1.,r=22.; for(int i=0;i<LITE_N(4,2);i++){ float h=e_field(w.xz+d*r).b; s=min(s,smoothstep(8.,-8.,h-w.y-3.-r*tn)); r*=LITE_N(2.1,3.4); } return s;
#else
 return 1.;
#endif
}
float e_sh2(vec3 w, vec3 n){ if(uShadowOn2<.5) return e_farSun(w); vec4 c=uShadowMat2*vec4(w+n*uShadowInfo.y*1.3,1.); vec3 p=c.xyz*.5+.5; vec2 e=abs(p.xy-.5); float edge=max(e.x,e.y); if(edge>.5||p.z>1.) return e_farSun(w); p.z-=uShadowInfo.w; float t=uShadowTexel*.6, s;
  s=(LITE_N(true,false)&&uFx.y>.5&&e_fine)?.25*(texture(uShadowTex2,p+vec3(t,t*.4,0.))+texture(uShadowTex2,p+vec3(-t*.4,t,0.))+texture(uShadowTex2,p+vec3(-t,-t*.4,0.))+texture(uShadowTex2,p+vec3(t*.4,-t,0.))):texture(uShadowTex2,p); if(edge>.44) s=mix(s,e_farSun(w),smoothstep(.44,.5,edge)); return s; }
float sunShadow(vec3 w, vec3 n){ if(uShadowOn<.5) return 1.; float nl=clamp(dot(n,uSunDir),0.,1.); vec4 c=uShadowMat*vec4(w+n*uShadowInfo.x*(1.+1.6*(1.-nl)),1.); vec3 p=c.xyz*.5+.5; vec2 e=abs(p.xy-.5); float edge=max(e.x,e.y); if(edge>.5||p.z>1.) return e_sh2(w,n);
  p.z-=uShadowInfo.z; float t=uShadowTexel; float s=texture(uShadowTex,p);
  #ifndef CHEAP
  if(uFx.y>.5&&e_fine) s=s*.2+.2*(texture(uShadowTex,p+vec3(t,t*.4,0.))+texture(uShadowTex,p+vec3(-t*.4,t,0.))+texture(uShadowTex,p+vec3(-t,-t*.4,0.))+texture(uShadowTex,p+vec3(t*.4,-t,0.)));
  #endif
  if(edge>.44) s=mix(s,e_sh2(w,n),smoothstep(.44,.5,edge)); return s; }
${FOG_FN}
vec3 applyFog(vec3 col, vec3 w){ vec4 f=fogAt(w); return mix(col,f.rgb,f.a); }
vec4 scorchAt(vec2 xz){ ${METRO ? `vec2 d=abs(xz-uScorchXf.xy); return max(d.x,d.y)<uScorchXf.z?textureLod(uScorch,vec3(xz/4096.,1.),0.):textureLod(uScorch,vec3(xz/${(HALF * 2).toFixed(1)}+.5,0.),0.);` : `return texture(uScorch, xz/${(HALF * 2).toFixed(1)}+.5);`} }
float cloudSun(vec3 w){ if(uCloud.w<=0.) return 1.; vec2 q=(w.xz+uSunDir.xz*((1100.-w.y)/max(uSunDir.y,.2)))*uCloud.z+uCloud.xy; float c=texture(uCloudTex,q).a; float k=.8-.34*uCloudCover; return 1.-uCloud.w*smoothstep(k,k+.2,c); }
// disaster mode. x: sun left behind the mushroom clouds (stem as a leaning rod, head as an ellipsoid), y: sky left under their heads
vec2 e_plume(vec3 w){ vec2 r=vec2(1.); for(int i=0;i<2;i++){ vec4 A=uPlumeA[i],B=uPlumeB[i],C=uPlumeC[i]; if(B.w<=0.) continue; vec3 k=vec3(1.,B.w/C.x,1.),o=(w-B.xyz)*k,d=normalize(uSunDir*k); float e=length(cross(o,d))/B.w; float n=(texture(uCloudTex,w.xz/(B.w*3.)+.3).a-.5)*.3; r.x*=1.-.86*C.y*smoothstep(1.12,.72,e+n);
  vec3 a=B.xyz-A.xyz,q=w-A.xyz,m=cross(a,uSunDir); float g=abs(dot(q,m))/max(length(m),1e-3),h=dot(cross(q,uSunDir),m)/max(dot(m,m),1e-3); r.x*=1.-.8*C.z*smoothstep(1.25,.6,g/(A.w*(1.+max(0.,h-.6)))+n)*smoothstep(-.05,.02,h)*smoothstep(1.1,.9,h);
  float D=length(w.xz-B.xz); r.y*=1.-.5*C.y*B.w/(B.w+.45*max(B.y-w.y,0.)+1.6*max(0.,D-B.w)); } return r; }
// light left on the way to the burst: the city height raster, sampled along the ray
float e_burstShade(vec3 w,vec3 l){ if(uFieldOn<.5) return 1.; float h=max(length(l.xz),1e-3),s=1.,r=13.; vec2 d=l.xz/h; float tn=l.y/h; for(int i=0;i<LITE_N(9,5);i++){ if(r>h) break; float y=e_field(w.xz+d*r).b; s=min(s,smoothstep(5.,-3.,y-w.y-2.5-r*tn)); r=r*LITE_N(1.28,1.6)+5.; } return s; }
// how much sky a point sees, from the blurred city height raster: canyons and courtyards go dark, ruins open up
float skyVis(vec3 w, vec3 n){ if(uFieldOn<.5) return 1.; vec4 h=e_field(w.xz+n.xz*11.); float y=w.y+2.; return mix(.26,1.,1./(1.+.04*max(h.r-y,0.)+.012*max(h.g-y,0.))); }
// what a mirror-ish surface sees: sky gradient, moving clouds, and the neighbouring skyline taken from the height raster
vec3 skyMirror(vec3 R, vec3 w, float rough, float vis){ float up=max(R.y,0.), s=max(dot(R,uSunDir),0.); vec3 c=mix(mix(uFogColor,uFogSun,s*s*s*s*s*.75),uSkyColor*vec3(.62,.78,1.),1.-exp(-up*3.2)); vec3 g=uGroundColor*.7+uSunColor*.03;
#ifndef LITE
  if(uFx.x>.5&&rough<.55){ if(R.y>.02){ float cl=texture(uCloudTex,R.xz/(R.y+.22)*.11+uCloud.xy*2.).r; c=mix(c,uFogSun*(.35+.75*s*s)+uSkyColor*.35,smoothstep(.5,.72,cl)*.55*smoothstep(.02,.2,R.y)); }
   if(uFieldOn>.5){ float D=R.y>.6?30.:95.; vec3 q=w+R*D; vec4 h=e_field(q.xz); float o=smoothstep(-4.-18.*rough,6.+18.*rough,h.b-q.y); vec2 rs=normalize(R.xz+1e-4); vec3 b=mix(uSkyColor*.16+uGroundColor*.35,uSunColor*.15,max(0.,-dot(rs,uSunDir.xz))*smoothstep(-60.,40.,q.y-h.a-20.)); g=b; c=mix(c,b,o); } }
#endif
  c=mix(g,c,smoothstep(-.08-.3*rough,.05+.3*rough,R.y)); return c*mix(.45,1.,vis)+uFogSun*pow(s,mix(90.,8.,rough))*(1.-rough)*1.4*vis; }
vec3 shade(Surface s, vec3 w){
  vec3 V=uCam-w, N=s.normal; float e_px=length(V); V/=e_px; e_px*=uPix;
#ifdef METRO
  e_fine=e_px<1.1; if(e_px>2.5) s.rough=max(s.rough,.56); // coarse pixels: no cloud and skyline reads in reflections
#endif
  float vis=skyVis(w,N), ao=min(s.ao,vis), shS=shipSky(w), sky=shS*ao; float nl=max(dot(N,uSunDir),0.); float sh=nl>0.?sunShadow(w,N)*shipShade(w)*cloudSun(w):0.; if(uPlumeB[0].w+uPlumeB[1].w>0.){ vec2 e_p=e_plume(w); sh*=e_p.x; sky*=e_p.y; }
  vec3 H=normalize(V+uSunDir); float nv=max(dot(N,V),.02);
  float sp=exp2(10.*(1.-s.rough)+1.); float spec=pow(max(dot(N,H),0.),sp)*(sp+8.)*.04; vec3 f0=mix(vec3(.04),s.albedo,s.metal); vec3 fr=f0+(1.-f0)*pow(max(1.-nv,0.),5.)*(1.-s.rough);
  vec3 diff=s.albedo*(1.-s.metal*.85); float side=dot(N.xz,uSunDir.xz);
  vec3 amb=mix(uGroundColor,uSkyColor,N.y*.5+.5)*sky+uFogSun*(.13*max(side,0.)*sky)+uSunColor*((.5-.5*N.y)*.055*uSunDir.y*(.35+.65*ao)); // sky dome, warm horizon on the sun side, bounce off sunlit streets
  vec3 c=diff*(uSunColor*nl*sh+amb)+uSunColor*fr*spec*nl*sh+skyMirror(reflect(-V,N),w,s.rough,vis)*shS*fr*(1.-s.rough*.8);
  for(int i=0;i<NLIGHTS;i++){ if(i>=uLightN) break; vec3 l=uLightPos[i].xyz-w; float r=uLightPos[i].w; float d2=dot(l,l); if(d2>r*r) continue; float a=1.-d2/(r*r); a*=a; vec3 ln=l*inversesqrt(d2+.01); c+=((diff+.03)*(max(dot(N,ln),0.)*.85+.15)+fr*pow(max(dot(N,normalize(V+ln)),0.),sp)*sp*.06)*uLightCol[i]*a; }
  if(uLightMapXf.w>.5){ vec2 q=(w.xz-uLightMapXf.xy)*uLightMapXf.z; vec2 e=abs(q); float k=smoothstep(.5,.44,max(e.x,e.y)); if(k>0.){ vec4 m=texture(uLightMap,q+.5); float dy=m.a*100./max(m.r+m.g+m.b,1e-3)-w.y; c+=(diff+.03)*m.rgb*k*(.5+.4*N.y*clamp(dy*.2,-1.,1.))/(1.+dy*dy*.0009); } }
  for(int i=0;i<${NSHIP};i++){ vec4 h=uShip[i]; if(h.w<=0.||w.y>h.y) continue; vec3 l=vec3(h.x,h.y,h.z)-w; float d=length(l); float a=max(0.,1.-d/(h.w*3.)); c+=diff*uShipGlow[i].rgb*a*a*(max(dot(N,l/d),0.)*.8+.2); }
  if(uBurst.w>0.){ vec3 l=uBurst.xyz-w; float d=length(l); l/=d; float n=dot(N,l); c+=diff*uBurstC*((n>0.?n*e_burstShade(w,l):0.)+.06*ao)/(1.+d*d/(uBurst.w*uBurst.w)); }
  if(uWave.z>=0.){ float d=length(w.xz-uWave.xy)-uWave.z; c+=(diff+.02)*vec3(9.,3.6,1.1)*uWave.w*exp(-abs(d)*.012); }
  return c+s.emissive;
}
`;
/* makeWorldMaterial({ env, name, attributes, varyings, vertex, surface, uniforms, defines, side, flat, scorch, depthDiscard })
   attributes : GLSL 'in ...' declarations for custom attributes (position/normal/uv are auto-declared by three; instanceMatrix too for InstancedMesh)
   varyings   : lines like 'vec3 vCol; flat float vId;' WITHOUT in/out — each statement is emitted as out (vs) / in (fs). End each with ';'
   vertexPars / fragmentPars : extra GLSL functions/uniform decls
   vertex     : code run after defaults. In scope & mutable: vec3 p,n (object space); vec3 wp, wn (world). Set wp & wn (already defaulted from modelMatrix[*instanceMatrix]). Set 'wp=vec3(0,-1e5,0)' style / kill=true to hide an instance.
   surface    : code; mutable 'Surface s'; const vec3 wpos; varyings; sets s.albedo, s.emissive, s.rough ... s.normal defaults to normalize(vWN) (or face normal if flat:true)
   scorch     : apply the global scorch map (soot + embers) automatically, default true
   Returned material.userData.depth is the matching shadow-pass material. Call castShadow(mesh) to make it cast. */
export function makeWorldMaterial(o) {
  const { env } = o; const vary = (o.varyings || '').split(';').map(s => s.trim()).filter(Boolean); const io = k => vary.map(v => v.startsWith('flat ') ? `flat ${k} ${v.slice(5)};` : `${k} ${v};`).join('\n');
  const vs = depth => `precision highp float; precision highp int; uniform float uTime,uAlpha,uTickDt; ${depth ? '' : 'uniform vec3 uCam;'} ${depth ? 'uniform vec3 uCam;' : ''}
${NOISE_GLSL}
${o.attributes || ''}
${io('out')}
out vec3 vWP; out vec3 vWN; ${depth ? 'const int uQn=0;' : quakeVert(/^struct/.test(o.name))} ${o.vertexPars || ''}
void main(){ vec3 p=position; vec3 n=normal; mat4 M=modelMatrix;
#ifdef USE_INSTANCING
 M=M*instanceMatrix;
#endif
 vec3 wp=(M*vec4(p,1.)).xyz; vec3 wn=normalize(mat3(M)*n); bool kill=false; vec3 qa=vec3(0.,-1e4,0.); vec4 qs=vec4(0.); /* earthquake: foot of a rigid thing; height above it, full height if it swings, building number + 1 */
 ${o.vertex || ''}
 vWP=wp; vWN=wn; ${depth || o.name === 'water' ? '' : 'if(uQn>0) quake(wp,vWN,qa,qs); /* only the picture moves: light and patterns stay with the place */'} gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); if(kill) gl_Position=vec4(2.,2.,2.,1.); }`;
  const u = { ...env.u, ...(o.uniforms || {}) }; const defines = { NLIGHTS: env.quality.lights, ...(env.quality.name === 'low' ? { CHEAP: 1 } : {}), ...(env.quality.lite ? { LITE: env.quality.lite } : {}), ...(o.defines || {}) };
  const m = new THREE.ShaderMaterial({ name: o.name || 'world', glslVersion: THREE.GLSL3, uniforms: u, defines, side: o.side ?? THREE.FrontSide, vertexShader: vs(false), fragmentShader: `precision highp float; precision highp int;
${ENV_PARS}
${NOISE_TEX_GLSL}
in vec3 vWP; in vec3 vWN;
${LIGHT_GLSL}
${DETAIL_GLSL}
${io('in')}
 layout(location=0) out vec4 outColor; ${POWERED.test(o.name) ? QUAKE_FRAG : ''} ${o.fragmentPars || ''}
void main(){ vec3 wpos=vWP; Surface s; s.albedo=vec3(.6); s.emissive=vec3(0.); s.rough=.8; s.metal=0.; s.ao=1.; s.alpha=1.; s.scorch=1.;
 s.normal=${o.flat ? 'normalize(cross(dFdx(vWP),dFdy(vWP)))' : 'normalize(vWN)'}; ${o.side === THREE.DoubleSide && !o.flat ? 'if(!gl_FrontFacing) s.normal=-s.normal;' : ''}
 ${o.surface || ''}
 ${POWERED.test(o.name) ? 'if(uQn>0) s.emissive*=q_power(wpos.xz);' : ''}
 ${o.scorch === false ? '' : `if(uDis0.w>0.){ vec3 l=uDis0.xyz-wpos; float d=length(l.xz),f=smoothstep(.0,.45,dot(s.normal,normalize(l)))*smoothstep(uDis0.w,uDis0.w*.45,d),n=noise2(wpos.xz*.31+wpos.y*.23),e=max(s.normal.y,0.); ${o.name === 'fx-debris' ? '' : 's.emissive*=smoothstep(uDis1.x*.94,uDis1.x+1.,d+n*30.);'} s.albedo*=1.-uDis1.y*f*(.45+.4*n); s.emissive+=vec3(1.5,.36,.05)*uDis1.z*f*f*(1.-.93*e)*smoothstep(.35,.95,n); s.albedo=mix(s.albedo,vec3(.33,.315,.295),uDis2.x*e*smoothstep(.2,.8,n+.25)*.8); s.albedo*=1.-.5*uDis1.w*e; s.rough=mix(s.rough,.22,uDis1.w*e*smoothstep(.35,.7,n)); } { vec4 sc=scorchAt(wpos.xz); if(uFlood.y>0.&&sc.a<.995){ float fl=(1.-sc.a)*80.,n=noise2(wpos.xz*.37+wpos.y*.31),w=uFlood.y*smoothstep(.3,-.3,wpos.y-fl+(n-.5)*.9),e=clamp(s.normal.y,0.,1.); s.albedo=mix(s.albedo,mix(vec3(.07,.052,.034),vec3(.15,.118,.08),n),w*mix(.5+.3*n,.6+.38*n,e)); s.rough=mix(s.rough,.3+.4*n,w*.8); s.emissive*=1.-w; } float k=sc.r*s.scorch; s.albedo=mix(s.albedo,vec3(.022,.02,.019)+s.albedo*.12,min(k,.93)); s.albedo=mix(s.albedo,vec3(.42,.38,.34),sc.b*.55*s.scorch*clamp(s.normal.y*.6+.4,0.,1.)); s.rough=mix(s.rough,1.,k); s.emissive*=1.-min(k*1.2,1.); if(sc.g>.004) s.emissive+=vec3(2.5,.56,.08)*pow(sc.g,1.5)*s.scorch*smoothstep(.62,1.05,noise2(wpos.xz*.21+wpos.y*.3)*.62+noise2(wpos.xz*1.3-wpos.y)*.38+noise2(wpos.xz*5.7)*.22)*(.75+.25*sin(uTime*2.3+wpos.x*.7+wpos.z*.5)); }`}
 vec3 c=applyFog(shade(s,wpos),wpos); outColor=vec4(min(c,vec3(60.)),s.alpha); }` });
  m.userData.depth = new THREE.ShaderMaterial({ name: (o.name || 'world') + '-depth', glslVersion: THREE.GLSL3, uniforms: u, defines, side: o.shadowSide ?? THREE.DoubleSide, vertexShader: vs(true), colorWrite: false,
    fragmentShader: `precision highp float; precision highp int; ${o.depthDiscard ? NOISE_GLSL + io('in') + 'in vec3 vWP;' + (o.fragmentPars || '') : ''} layout(location=0) out vec4 o_; void main(){ ${o.depthDiscard || ''} o_=vec4(1.); }` });
  return m;
}
export const SHADOW_LAYER = 1;
// near: cast only in the sharp near cascade (small or fast things whose shadow would be under a texel far away)
export function castShadow(mesh, on = true, near = false) { mesh.userData.cast = on; mesh.userData.castNear = near; if (on) mesh.layers.enable(SHADOW_LAYER); else mesh.layers.disable(SHADOW_LAYER); return mesh; }
// For unlit/transparent FX shaders: include FOG_GLSL to get applyFog-compatible fogging.
export const FOG_GLSL = `uniform float uFogDensity; uniform vec3 uFogColor,uFogSun,uCam,uSunDir; uniform vec4 uSmoke; ${FOG_FN} float fogAmount(vec3 w){ return fogAt(w).a; } vec3 fogColor(vec3 w){ return fogAt(w).rgb; }`;
