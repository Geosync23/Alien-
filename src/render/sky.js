// Dusk sky: gradient that matches the fog exactly at the horizon, lit cumulus layer with silver linings, high cirrus, sun, stars. Drawn after opaque geometry, so it only costs visible pixels.
import * as THREE from 'three';
import { NOISE_GLSL } from './material.js';
export function createSky(env) { const m = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 20), new THREE.ShaderMaterial({ name: 'sky', glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, uniforms: env.u,
  vertexShader: `out vec3 vD; void main(){ vD=position; vec4 q=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=q.xyww*vec4(1.,1.,.99999,1.); }`,
  fragmentShader: `precision highp float; in vec3 vD; layout(location=0) out vec4 o; uniform vec3 uSunDir,uSkyColor,uFogColor,uFogSun,uSunColor; uniform float uTime,uNight,uCloudCover; uniform vec4 uCloud,uSmoke; uniform sampler2D uCloudTex; ${NOISE_GLSL}
 void main(){ vec3 d=normalize(vD); float h=max(d.y,0.),s=max(dot(d,uSunDir),0.); float s5=s*s*s*s*s; float over=smoothstep(.6,.84,uCloudCover);
  vec3 hor=mix(uFogColor,uFogSun,s5*.75), mid=mix(uFogColor*.75+uSkyColor*.35,uFogSun*.8+uSkyColor*.2,s*s*.55*(1.-over)), zen=uSkyColor*mix(vec3(.3,.42,.62),vec3(.9),over);
  vec3 c=mix(hor,mid,1.-exp(-h*11.)); c=mix(c,zen,1.-exp(-h*2.9)); c+=(1.-over)*(uFogSun*(pow(s,28.)*.35+pow(s,240.)*.9)); float disc=smoothstep(.99935,.99965,s)*(1.-over);
  float cov=0.; if(d.y>.004){
   vec2 q=d.xz/(d.y+.1); float hz=smoothstep(.004,.1,d.y);
   float ci=texture(uCloudTex,q*vec2(.045,.06)+uCloud.xy*.4+.2).g; ci=smoothstep(.42,1.,ci)*hz*.6*(1.-over); c=mix(c,uFogSun*(.42+.9*s*s)+uSkyColor*.3,ci); 
   vec2 p=q*.085+uCloud.xy*1.7; float k=1.03-uCloudCover; vec2 toS=normalize(uSunDir.xz+1e-4)*.013; float e=texture(uCloudTex,p*4.7+uTime*.0011).r-.45; float a=texture(uCloudTex,p).r+e*.24, b=texture(uCloudTex,p+toS).r+e*.17;
   float dn=smoothstep(k,k+.2,a), th=smoothstep(k,k+.42,a); float lit=clamp((a-b)*4.2+.42,0.,1.); vec3 dark=uSkyColor*.42+uFogColor*.3, br=mix(uFogSun*vec3(1.,.95,.98)*(.62+1.1*s*s*s),uSkyColor*1.25,over*.8);
   vec3 cl=mix(dark,br,lit*(1.-th*.45)); cl+=uFogSun*pow(s,14.)*(1.-th)*2.2*(1.-over); cov=dn*hz*mix(.94,1.,over); c=mix(c,mix(hor,cl,smoothstep(0.,.2,d.y)),cov); }
  c+=uSunColor*7.*disc*(1.-cov*.96);
  if(uNight>.6){ vec2 g=d.xz/(d.y+.35)*300.; float st=step(.9965,hash21(floor(g)))*smoothstep(.5,.0,length(fract(g)-.5)); c+=st*(uNight-.6)*h*5.*(1.-cov)*(.7+.3*sin(uTime*3.+floor(g.x))); }
  float sm=1.-exp(-uSmoke.w*2600.*exp(-h*7.)); c=mix(c,uSmoke.rgb*(.8+.9*s5),sm*.85); c*=1.+(hash21(gl_FragCoord.xy)-.5)*.02; o=vec4(c,1.); }` })); m.frustumCulled = false; m.renderOrder = 50; return m; }
