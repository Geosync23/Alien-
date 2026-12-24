import * as THREE from 'three';
import { NOISE_GLSL } from './material.js';
export function createSky(env) { const m = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 20), new THREE.ShaderMaterial({ name: 'sky', glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, uniforms: env.u,
  vertexShader: `out vec3 vD; void main(){ vD=position; vec4 q=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=q.xyww*vec4(1.,1.,.99999,1.); }`,
  fragmentShader: `precision highp float; in vec3 vD; out vec4 o; uniform vec3 uSunDir,uSkyColor,uFogColor,uFogSun,uSunColor; uniform float uTime,uNight; ${NOISE_GLSL}
 void main(){ vec3 d=normalize(vD); float h=max(d.y,0.); float s=max(dot(d,uSunDir),0.); vec3 hor=mix(uFogColor,uFogSun,pow(s,5.)*.75); vec3 zen=uSkyColor*vec3(.32,.42,.62); vec3 c=mix(hor,zen,1.-exp(-h*4.2)); c+=uFogSun*pow(s,40.)*.6+uSunColor*2.5*smoothstep(.9994,.9998,s);
  if(d.y>.015){ vec2 p=d.xz/(d.y+.13)*1.3; float n=fbm2(p*1.1+uTime*.004)*.75+fbm2(p*3.7-uTime*.006)*.3; float cl=smoothstep(.5,.82,n)*smoothstep(.015,.16,d.y); vec3 lit=mix(uSkyColor*.55,uFogSun*1.05,.28+.6*pow(s,2.)+.25*(1.-h)); c=mix(c,lit*(1.25-n*.55),cl*.8); }
  c+=step(.9975,hash21(floor(d.xz/(d.y+.4)*420.)))*max(0.,uNight-.6)*h*2.; o=vec4(c,1.); }` })); m.frustumCulled = false; m.renderOrder = -10; return m; }
