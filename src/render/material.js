// One lighting model for everything in the world. All opaque world geometry should use makeWorldMaterial().
import * as THREE from 'three';
import { HALF } from '../shared/const.js';
import { NLIGHT, NSHIP } from './env.js';
export const NOISE_GLSL = `
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash21(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return noise2(p)*.5+noise2(p*2.03+7.1)*.27+noise2(p*4.1+3.7)*.15+noise2(p*8.3)*.08;}
`;
export const ENV_PARS = `
uniform float uTime,uNight,uFogDensity,uShadowOn,uShadowTexel,uShadowBias; uniform vec3 uSunDir,uSunColor,uSkyColor,uGroundColor,uFogColor,uFogSun,uCam;
uniform mat4 uShadowMat; uniform highp sampler2DShadow uShadowTex; uniform vec4 uLightPos[${NLIGHT}]; uniform vec3 uLightCol[${NLIGHT}]; uniform vec4 uShip[${NSHIP}]; uniform vec4 uShipGlow[${NSHIP}]; uniform sampler2D uScorch; uniform vec4 uWave;
`;
export const LIGHT_GLSL = `
struct Surface{ vec3 albedo; vec3 emissive; vec3 normal; float rough; float metal; float ao; float alpha; float scorch; };
float shipShade(vec3 w){ float s=1.; for(int i=0;i<${NSHIP};i++){ vec4 h=uShip[i]; if(h.w<=0.||w.y>h.y) continue; // project along the sun onto the hull plane
  float k=(h.y-w.y)/max(uSunDir.y,.15); vec2 q=w.xz+uSunDir.xz*k-h.xz; float d=length(q); s*=mix(.12,1.,smoothstep(h.w*.9,h.w*1.12,d)); } return s; }
float shipSky(vec3 w){ float s=1.; for(int i=0;i<${NSHIP};i++){ vec4 h=uShip[i]; if(h.w<=0.||w.y>h.y) continue; float d=length(w.xz-h.xz); s*=mix(.5,1.,smoothstep(h.w*.4,h.w*1.9,d)); } return s; }
float sunShadow(vec3 w, vec3 n){ if(uShadowOn<.5) return 1.; vec4 c=uShadowMat*vec4(w+n*.35,1.); vec3 p=c.xyz/c.w*.5+.5; vec2 e=abs(p.xy-.5); float edge=max(e.x,e.y); if(edge>.5||p.z>1.) return 1.;
  p.z-=uShadowBias; float t=uShadowTexel; float s=texture(uShadowTex,p); 
  #ifndef CHEAP
  s=s*.2+.2*(texture(uShadowTex,p+vec3(t,t*.4,0.))+texture(uShadowTex,p+vec3(-t*.4,t,0.))+texture(uShadowTex,p+vec3(-t,-t*.4,0.))+texture(uShadowTex,p+vec3(t*.4,-t,0.)));
  #endif
  return mix(s,1.,smoothstep(.42,.5,edge)); }
vec3 applyFog(vec3 col, vec3 w){ vec3 d=w-uCam; float L=length(d); vec3 r=d/L; float hf=exp(-max(0.,min(w.y,uCam.y))*.0022); float f=1.-exp(-L*uFogDensity*(.35+hf)); float sg=pow(max(dot(r,uSunDir),0.),5.); return mix(col,mix(uFogColor,uFogSun,sg*.75),f); }
vec4 scorchAt(vec2 xz){ return texture(uScorch, xz/${(HALF * 2).toFixed(1)}+.5); }
vec3 shade(Surface s, vec3 w){
  vec3 V=normalize(uCam-w), N=s.normal; float sh=sunShadow(w,N)*shipShade(w), sky=shipSky(w)*s.ao;
  float nl=max(dot(N,uSunDir),0.); vec3 H=normalize(V+uSunDir); float nv=max(dot(N,V),.02);
  float sp=exp2(10.*(1.-s.rough)+1.); float spec=pow(max(dot(N,H),0.),sp)*(sp+8.)*.04; vec3 f0=mix(vec3(.04),s.albedo,s.metal); vec3 fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-s.rough);
  vec3 diff=s.albedo*(1.-s.metal*.85);
  vec3 amb=mix(uGroundColor,uSkyColor,N.y*.5+.5)*sky; 
  vec3 R=reflect(-V,N); vec3 envc=mix(uGroundColor*.8,mix(uFogColor,uSkyColor,clamp(R.y*1.6,0.,1.)),smoothstep(-.1,.15,R.y))*sky*1.2+uFogSun*pow(max(dot(R,uSunDir),0.),24.)*sh*(1.-s.rough);
  vec3 c=diff*(uSunColor*nl*sh+amb)+uSunColor*fr*spec*nl*sh+envc*fr*(1.-s.rough*.8);
  for(int i=0;i<NLIGHTS;i++){ vec3 l=uLightPos[i].xyz-w; float r=uLightPos[i].w; float d2=dot(l,l); if(d2>r*r) continue; float a=1.-d2/(r*r); a*=a; vec3 ln=l*inversesqrt(d2+.01); c+=(diff+.03)*uLightCol[i]*a*(max(dot(N,ln),0.)*.85+.15); }
  for(int i=0;i<${NSHIP};i++){ vec4 h=uShip[i]; if(h.w<=0.||w.y>h.y) continue; vec3 l=vec3(h.x,h.y,h.z)-w; float d=length(l); float a=max(0.,1.-d/(h.w*3.)); c+=diff*uShipGlow[i].rgb*a*a*(max(dot(N,l/d),0.)*.8+.2); }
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
out vec3 vWP; out vec3 vWN; ${o.vertexPars || ''}
void main(){ vec3 p=position; vec3 n=normal; mat4 M=modelMatrix;
#ifdef USE_INSTANCING
 M=M*instanceMatrix;
#endif
 vec3 wp=(M*vec4(p,1.)).xyz; vec3 wn=normalize(mat3(M)*n); bool kill=false;
 ${o.vertex || ''}
 vWP=wp; vWN=wn; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); if(kill) gl_Position=vec4(2.,2.,2.,1.); }`;
  const u = { ...env.u, ...(o.uniforms || {}) }; const defines = { NLIGHTS: env.quality.lights, ...(env.quality.name === 'low' ? { CHEAP: 1 } : {}), ...(o.defines || {}) };
  const m = new THREE.ShaderMaterial({ name: o.name || 'world', glslVersion: THREE.GLSL3, uniforms: u, defines, side: o.side ?? THREE.FrontSide, vertexShader: vs(false), fragmentShader: `precision highp float; precision highp int;
${ENV_PARS}
${NOISE_GLSL}
${LIGHT_GLSL}
${io('in')}
in vec3 vWP; in vec3 vWN; layout(location=0) out vec4 outColor; ${o.fragmentPars || ''}
void main(){ vec3 wpos=vWP; Surface s; s.albedo=vec3(.6); s.emissive=vec3(0.); s.rough=.8; s.metal=0.; s.ao=1.; s.alpha=1.; s.scorch=1.;
 s.normal=${o.flat ? 'normalize(cross(dFdx(vWP),dFdy(vWP)))' : 'normalize(vWN)'}; ${o.side === THREE.DoubleSide && !o.flat ? 'if(!gl_FrontFacing) s.normal=-s.normal;' : ''}
 ${o.surface || ''}
 ${o.scorch === false ? '' : `{ vec4 sc=scorchAt(wpos.xz); float k=sc.r*s.scorch; s.albedo=mix(s.albedo,vec3(.022,.02,.019)+s.albedo*.12,min(k,.93)); s.albedo=mix(s.albedo,vec3(.42,.38,.34),sc.b*.55*s.scorch*clamp(s.normal.y*.6+.4,0.,1.)); s.rough=mix(s.rough,1.,k); s.emissive=s.emissive*(1.-min(k*1.2,1.))+vec3(2.6,.62,.1)*pow(sc.g,1.5)*s.scorch*smoothstep(.45,.8,noise2(wpos.xz*.35+wpos.y*.3)+noise2(wpos.xz*1.7)*.3); }`}
 vec3 c=applyFog(shade(s,wpos),wpos); outColor=vec4(min(c,vec3(60.)),s.alpha); }` });
  m.userData.depth = new THREE.ShaderMaterial({ name: (o.name || 'world') + '-depth', glslVersion: THREE.GLSL3, uniforms: u, defines, side: o.shadowSide ?? THREE.DoubleSide, vertexShader: vs(true), colorWrite: false,
    fragmentShader: `precision highp float; precision highp int; ${o.depthDiscard ? NOISE_GLSL + io('in') + 'in vec3 vWP;' + (o.fragmentPars || '') : ''} layout(location=0) out vec4 o_; void main(){ ${o.depthDiscard || ''} o_=vec4(1.); }` });
  return m;
}
export const SHADOW_LAYER = 1;
export function castShadow(mesh, on = true) { mesh.userData.cast = on; if (on) mesh.layers.enable(SHADOW_LAYER); else mesh.layers.disable(SHADOW_LAYER); return mesh; }
// For unlit/transparent FX shaders: include FOG_GLSL to get applyFog-compatible fogging.
export const FOG_GLSL = `uniform float uFogDensity; uniform vec3 uFogColor,uFogSun,uCam,uSunDir; float fogAmount(vec3 w){ float L=length(w-uCam); float hf=exp(-max(0.,min(w.y,uCam.y))*.0022); return 1.-exp(-L*uFogDensity*(.35+hf)); } vec3 fogColor(vec3 w){ vec3 r=normalize(w-uCam); return mix(uFogColor,uFogSun,pow(max(dot(r,uSunDir),0.),5.)*.75); }`;
