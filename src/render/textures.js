/* ===== TextureLibrary: tiling detail surfaces generated on the GPU at load, one sampler2DArray, ONE texture read per use. =====
   Every makeWorldMaterial() fragment shader can call the helpers below (fragmentPars and surface code). Nothing to bind or import.
   Without a library (test pages) they return neutral values, so no guards are needed.

   LAYERS (GLSL #defines; JS: TX.BRICK etc.)                      natural tile size in metres = what one repeat should span
     TX_ASPHALT 3  TX_ASPHALT_CRACK 6  TX_CONCRETE 3   TX_CONCRETE_STAIN 7  TX_BRICK 1.44 (6 x 16 bricks)  TX_STONE 3.2 (ashlar)
     TX_PAVING 2.4 (4 x 4 slabs)       TX_PLASTER 3    TX_RUST 2            TX_PANEL 4 (riveted, painted)  TX_CORRUGATED 2 (ribs run along v)
     TX_GRAVEL 1.6 TX_GRASS 2          TX_DIRT 3       TX_SAND 3            TX_RUBBLE 4                    TX_FOLIAGE 1.5
     TX_BARK 1     TX_GLASS 5 (smudges, drips)         TX_HULL 12 (alien plating; scale freely)

   THE ONE-LINERS (use these; they change s.albedo, s.normal and s.rough)
     detail(s, TX_BRICK, uv, k);                 uv in TILES (metres / tile size), any mapping you like. k = strength 0..1.5, 1 is normal
     detailTri(s, TX_CONCRETE, p, n, metres, k); picks the plane from the dominant axis of n. p,n may be world OR object space (use object
                                                 space for things that move, rotate or collapse). metres = size of one repeat; 0. = natural size
   THE PARTS, if you want to blend layers or mask them yourself
     struct Detail { vec3 alb;   // albedo multiplier, averages to about 1
                     vec2 n;     // slope in uv directions
                     float rough;// roughness delta, -.5 .. .5
                     float tone; // raw 0..1 value (crack/mortar/gap = low): good as a mask or for weathering
                     vec2 uv; };
     Detail detailUV(int layer, vec2 uv);        1 read
     Detail detailUV2(int layer, vec2 uv);       2 reads, breaks up visible repetition over large areas (ground, big walls)
     vec2   detailMap(vec3 p, vec3 n);           dominant-axis planar uv in metres
     Detail detailMix(Detail a, Detail b, float t);
     void   detailApply(inout Surface s, Detail d, float k);
     void   detailBump(inout Surface s, vec2 uv, vec2 slope);  bend s.normal by a slope given in uv directions
   Set s.albedo to the average colour first, then call detail(): brick mortar, rust stains, grass colour shifts come with the layer.
   Far away the mip chain fades to neutral by itself, so do not fade by hand. Keep it to 1 or 2 calls per pixel.
   noise2() / fbm2() in fragment shaders now cost one texture read per octave rather than four hashes; use them freely.
*/
import * as THREE from 'three'; import { METRO } from '../shared/const.js'; import { WideField } from './wide.js';
import { CityField } from './field.js';
const L = [ // name, natural size m, low tone colour multiplier, high tone colour multiplier, bump
  ['ASPHALT', 3, [.55, .55, .58], [1.75, 1.7, 1.62], 1], ['ASPHALT_CRACK', 6, [.3, .3, .32], [1.5, 1.47, 1.42], 1], ['CONCRETE', 3, [.6, .59, .57], [1.28, 1.27, 1.25], .7], ['CONCRETE_STAIN', 7, [.42, .37, .31], [1.32, 1.31, 1.28], .8],
  ['BRICK', 1.44, [.62, .72, .78], [1.42, 1.24, 1.12], 1.2], ['STONE', 3.2, [.42, .41, .4], [1.3, 1.27, 1.2], 1.2], ['PAVING', 2.4, [.4, .39, .38], [1.28, 1.26, 1.22], 1], ['PLASTER', 3, [.55, .5, .45], [1.18, 1.18, 1.17], .6],
  ['RUST', 2, [.35, .24, .2], [1.6, 1.25, .95], 1], ['PANEL', 4, [.32, .3, .28], [1.45, 1.45, 1.47], 1], ['CORRUGATED', 2, [.42, .34, .28], [1.4, 1.42, 1.44], 1.6], ['GRAVEL', 1.6, [.3, .3, .31], [1.8, 1.74, 1.66], 1.4],
  ['GRASS', 2, [.36, .42, .34], [1.75, 1.6, 1.2], 1.3], ['DIRT', 3, [.5, .47, .44], [1.5, 1.45, 1.36], 1.1], ['SAND', 3, [.8, .78, .75], [1.2, 1.2, 1.18], .8], ['RUBBLE', 4, [.2, .19, .185], [1.8, 1.7, 1.58], 1.8],
  ['FOLIAGE', 1.5, [.25, .3, .24], [1.85, 1.7, 1.15], 1.6], ['BARK', 1, [.35, .33, .32], [1.6, 1.5, 1.4], 1.6], ['GLASS', 5, [.8, .78, .74], [1.1, 1.1, 1.1], .12], ['HULL', 12, [.28, .3, .33], [1.5, 1.52, 1.55], 1.2]];
export const LAYERS = L.length, TX = Object.fromEntries(L.map((l, i) => [l[0], i])), TILE = L.map(l => l[1]);
export const DETAIL_GLSL = `
${L.map((l, i) => `#define TX_${l[0]} ${i}`).join('\n')}
uniform highp sampler2DArray uDetTex; uniform float uDetOn; uniform vec4 uDetLo[${LAYERS}]; uniform vec4 uDetHi[${LAYERS}];
struct Detail{ vec3 alb; vec2 n; float rough; float tone; vec2 uv; };
Detail e_det(int l, vec4 t, vec2 uv){ vec4 lo=uDetLo[l], hi=uDetHi[l]; float m=lo.w; vec3 a=t.r<m?mix(lo.rgb,vec3(1.),t.r/m):mix(vec3(1.),hi.rgb,(t.r-m)/(1.-m)); return Detail(a,(t.gb-.5)*2.,t.a-.5,t.r,uv); }
Detail detailUV(int l, vec2 uv){ if(uDetOn<.5) return Detail(vec3(1.),vec2(0.),0.,.5,uv); return e_det(l,texture(uDetTex,vec3(uv,float(l))),uv); }
#ifdef LITE
Detail detailUV2(int l, vec2 uv){ return detailUV(l,uv*.77); }
#else
Detail detailUV2(int l, vec2 uv){ if(uDetOn<.5) return Detail(vec3(1.),vec2(0.),0.,.5,uv); vec4 a=texture(uDetTex,vec3(uv,float(l))),b=texture(uDetTex,vec3(uv.x*.2717-uv.y*.1131+.37,uv.x*.1131+uv.y*.2717+.71,float(l))); a.rgb+=(b.rgb-vec3(uDetLo[l].w,.5,.5))*vec3(.55,.4,.4); a.r=clamp(a.r,0.,1.); return e_det(l,a,uv); }
#endif
vec2 detailMap(vec3 p, vec3 n){ vec3 a=abs(n); return a.y>max(a.x,a.z)?p.xz:a.x>a.z?p.zy:p.xy; }
Detail detailMix(Detail a, Detail b, float t){ return Detail(mix(a.alb,b.alb,t),mix(a.n,b.n,t),mix(a.rough,b.rough,t),mix(a.tone,b.tone,t),a.uv); }
void detailBump(inout Surface s, vec2 uv, vec2 g){ vec3 N=s.normal,p1=dFdx(vWP),p2=dFdy(vWP); vec2 u1=dFdx(uv),u2=dFdy(uv); vec3 a=cross(p2,N),b=cross(N,p1); vec3 T=a*u1.x+b*u2.x,B=a*u1.y+b*u2.y; float m=max(dot(T,T),dot(B,B)); if(m>1e-20) s.normal=normalize(N-(T*g.x+B*g.y)*inversesqrt(m)*(dot(p1,cross(p2,N))<0.?-1.:1.)); }
void detailApply(inout Surface s, Detail d, float k){ if(uDetOn<.5) return; s.albedo*=mix(vec3(1.),d.alb,k); s.rough=clamp(s.rough+d.rough*k,.04,1.); 
#if !defined(LITE) || LITE < 2
 if(dot(d.n,d.n)>1e-4) detailBump(s,d.uv,d.n*k);
#endif
}
void detail(inout Surface s, int l, vec2 uv, float k){ detailApply(s,detailUV(l,uv),k); }
void detailTri(inout Surface s, int l, vec3 p, vec3 n, float metres, float k){ float m=metres>0.?metres:uDetHi[l].w; detailApply(s,detailUV(l,detailMap(p,n)/m),k); }
`;
const GEN = `precision highp float; precision highp int; in vec2 v; layout(location=0) out vec4 o; uniform int uL;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031+float(uL)*.0137); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ return vec2(h1(p),h1(p+57.31)); }
float vn(vec2 u, vec2 P){ vec2 p=u*P,i=floor(p),f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); vec2 j=mod(i+1.,P); i=mod(i,P); return mix(mix(h1(i),h1(vec2(j.x,i.y)),f.x),mix(h1(vec2(i.x,j.y)),h1(j),f.x),f.y); }
float vn(vec2 u, float P){ return vn(u,vec2(P)); }
float fb(vec2 u, vec2 P){ float a=.5,s=0.,t=0.; for(int i=0;i<5;i++){ s+=a*vn(u+float(i)*.173,P); t+=a; a*=.52; P*=2.; } return s/t; }
float fb(vec2 u, float P){ return fb(u,vec2(P)); }
vec4 wo(vec2 u, vec2 P, float jt){ vec2 p=u*P,i=floor(p),f=p-i; float a=9.,b=9.; vec2 id=vec2(0.); vec2 ra=vec2(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 c=mod(i+g,P); vec2 r=g+.5+(h2(c)-.5)*jt-f; float d=dot(r,r); if(d<a){ b=a; a=d; id=c; ra=r; } else if(d<b) b=d; } a=sqrt(a); b=sqrt(b); return vec4(a,b-a,h1(id+7.7),h1(id+3.1)); }
vec4 wo(vec2 u, float P){ return wo(u,vec2(P),1.); }
vec2 wp(vec2 u, float P, float k){ return u+(vec2(fb(u,P),fb(u+.37,P))-.5)*k; }
float sst(float a, float b, float x){ return smoothstep(a,b,x); }
vec3 asphalt(vec2 u){ vec4 a=wo(u,95.),b=wo(u+.31,41.); float st=sst(.55,.15,a.x), st2=sst(.42,.18,b.x)*step(.62,b.z); float m=fb(u,5.); float t=.34+.2*(m-.5)+st*(.08+.24*a.z*a.z)+st2*.26*b.w; float h=.35*st*(.4+.6*a.z)+.35*st2+.1*m; return vec3(t,h,.62-.25*st*a.w-.15*(m-.5)); }
float cracks(vec2 u, float P, float w){ vec2 q=wp(u,8.,.055); vec4 c=wo(q,P); return sst(w,w*.25,c.y); }
vec3 conc(vec2 u){ float m=fb(u,4.),f=fb(u+.2,34.),g=vn(u,240.); vec4 p=wo(u,38.); float pore=sst(.16,.07,p.x)*step(.72,p.z); float t=.56+.3*(m-.5)+.24*(f-.5)+.1*(g-.5)-.36*pore; return vec3(t,.5+.22*f+.05*g-.3*pore,.52+.3*(f-.5)); }
void rct(vec2 u, vec2 N, float of, out vec2 id, out vec2 f){ vec2 p=u*N; float r=floor(p.y); p.x+=of*mod(r,2.); id=mod(vec2(floor(p.x),r),N); f=fract(p); }
vec3 surf(vec2 u){
 if(uL==0) return asphalt(u);
 if(uL==1){ vec3 a=asphalt(u*2.); float k=max(cracks(u,5.,.05)*sst(.4,.55,fb(u+.1,3.)),cracks(u+.4,17.,.09)*sst(.55,.68,fb(u+.6,3.))); float pt=sst(.57,.585,fb(u+.23,3.)); a.x=mix(a.x,a.x*.72,pt); a.x*=1.-.9*k; a.y=a.y*.6+.15*pt-.55*k; return a; }
 if(uL==2) return conc(u);
 if(uL==3){ vec3 c=conc(u); float s=vn(u,vec2(46.,2.))*.6+vn(u+.3,vec2(110.,3.))*.4; float g=fb(u,3.); float r=sst(.5,.82,s*.65+g*.5); c.x-=.4*r; float e=sst(.7,.74,fb(u+.5,7.)); c.x-=.07*e; c.y-=.2*e; c.x-=.3*cracks(u+.2,4.,.022)*sst(.42,.6,g); c.y-=.35*cracks(u+.2,4.,.022); c.z-=.12*r; float y=abs(fract(u.y*2.)-.5); float l=sst(.496,.499,y); c.x-=.16*l; c.y-=.3*l; vec2 b=abs(fract(u*vec2(4.,2.)+vec2(.5,.25))-.5); float bh=sst(.03,.02,length(b*vec2(1.,2.)*.6)); c.x-=.16*bh; c.y-=.25*bh; return c; }
 if(uL==4){ vec2 id,f; vec2 q=u+(vec2(vn(u,40.),vn(u+.5,40.))-.5)*.0035; rct(q,vec2(6.,16.),.5,id,f); vec2 d=min(f,1.-f)*vec2(.24,.09); float e=min(d.x,d.y); float b=sst(.0035,.0085,e-.0025*vn(u,64.)); float r=h1(id),r2=h1(id+9.); float n=fb(u,28.),g=vn(u,200.); float t=mix(.17+.18*n,.44+.42*(r-.4)+.28*(n-.5)+.1*(g-.5)-step(.9,r2)*.2,b); float chip=sst(.7,.78,vn(u+.7,52.))*b; return vec3(clamp(t-.12*chip,0.,1.),b*(.75+.1*r)+.18*n*b-.3*chip+.1*g,.55+.15*(1.-b)-.18*r*b); }
 if(uL==5){ float ry=u.y*6.; float r=floor(ry); float n0=2.+2.*step(.5,h1(vec2(r,4.))); float sh=h1(vec2(r,8.)); vec2 p=vec2(u.x*n0+floor(sh*4.)*.25,ry); vec2 id=vec2(mod(floor(p.x),n0),r),f=fract(p); vec2 d=min(f,1.-f)*vec2(6./n0,1.); float e=min(d.x,d.y)-.03*vn(u,30.); float b=sst(.015,.075,e); float t=h1(id),n=fb(u,9.),g=fb(u+.3,40.); vec4 c=wo(u,30.); return vec3(mix(.14,.55+.3*(t-.5)+.35*(n-.5)+.3*(g-.5),b),b*.7+.35*g*b+.12*c.x*b,.6+.2*(g-.5)-.1*t); }
 if(uL==6){ vec2 id,f; rct(u,vec2(4.),0.,id,f); vec2 d=min(f,1.-f); float e=min(d.x,d.y)-.012*vn(u,46.); float b=sst(.006,.03,e); float t=h1(id),n=fb(u,8.),g=vn(u,190.); float k=step(.7,h1(id+3.))*cracks(u,5.,.03); vec4 p=wo(u,60.); float gum=sst(.2,.16,p.x)*step(.975,p.z); return vec3(mix(.12,.55+.28*(t-.5)+.35*(n-.5)+.16*(g-.5)-.35*gum,b)*(1.-.6*k),b*(.7+.1*t)+.1*g-.3*k,.55-.2*(n-.5)); }
 if(uL==7){ float n=fb(u,24.),g=fb(u+.4,90.),m=fb(u+.1,3.); float k=cracks(u,4.,.014)*sst(.4,.6,m); float pe=sst(.62,.8,fb(u+.77,9.)); float t=.62+.2*(m-.5)+.16*(n-.5)+.08*(g-.5)-.45*k-.14*pe; return vec3(t,.5+.28*n+.2*g-.4*k-.12*pe,.6+.2*(n-.5)); }
 if(uL==8){ float a=fb(u,5.),b=fb(u+.3,22.),c=fb(wp(u,6.,.1)+.6,12.); float fl=sst(.5,.56,c); return vec3(clamp(.45+.9*(a-.5)+.8*(b-.5)+.12*fl,0.,1.),.4*b+.25*fl+.1*a,.72+.2*(b-.5)); }
 if(uL==9){ vec2 id,f; rct(u,vec2(2.,3.),0.,id,f); vec2 d=min(f,1.-f)*vec2(2.,1.333); float e=min(d.x,d.y); float gp=sst(.006,.018,e); float t=h1(id); vec2 rp=abs(vec2(d.x-.055,fract(f.y*8.)-.5)*vec2(1.,.1667)),rq=abs(vec2(fract(f.x*12.)-.5,d.y-.055)*vec2(.1667,1.)); float rv=max(sst(.019,.012,length(rp)),sst(.019,.012,length(rq)))*step(.03,e); float n=fb(u,4.),w=fb(u+.4,26.); float sc=sst(.74,.8,vn(u,vec2(9.,170.)))*sst(.5,.7,vn(u+.3,11.)); float wr=sst(.62,.7,w+.16*sst(.12,0.,e)); float dr=sst(.55,.85,vn(u,vec2(44.,2.))*.7+n*.4); return vec3(clamp(mix(.06,.56+.16*(t-.5)+.2*(n-.5)-.24*dr-.36*wr+.3*sc+.12*rv,gp),0.,1.),gp*(.6+.06*t)+.3*rv-.1*wr,.42+.4*wr-.2*sc+.25*(n-.5)); }
 if(uL==10){ float a=u.x*6.2831853*16.; float r=sin(a)*.5+.5; float n=fb(u,5.); float dr=sst(.52,.8,vn(u,vec2(64.,2.))*.6+n*.5); float j=sst(.488,.496,abs(fract(u.y)-.5)); return vec3(clamp(.4+.2*r+.25*(n-.5)-.34*dr-.2*j,0.,1.),r*1.7-.4*j,.42+.35*dr); }
 if(uL==11){ vec4 a=wo(u,26.),b=wo(u+.4,58.); float sa=sst(.62,.05,a.x)*sst(0.,.16,a.y), sb=sst(.6,.1,b.x)*sst(0.,.2,b.y); float h=max(sa*(.6+.4*a.w),sb*.55); return vec3(clamp(.1+.62*mix(b.z*sb,a.z*.8+.2,step(sb*.55,sa*.8))*sst(.1,.5,h)+.2*h,0.,1.),h*1.1,.62); }
 if(uL==12){ float t=0.,h=0.; for(int i=0;i<4;i++){ float k=float(i); vec2 q=u+k*.21; vec2 w=vec2(q.x+floor(k*.5+.5)*(mod(k,2.)*2.-1.)*q.y,q.y); float b=vn(w,vec2(70.+0.*k,9.+3.*k)); float g=sst(.45,.95,b)*(.45+.2*k); if(g>h){ h=g; t=.3+.55*vn(w+.3,vec2(70.,2.)); } } float c=fb(u,6.); return vec3(clamp(mix(.12,t,sst(0.,.35,h))+.45*(c-.5),0.,1.),h*.9+.3*c,.7); }
 if(uL==13){ float a=fb(u,5.),b=fb(u+.2,30.); vec4 p=wo(u,34.); float s=sst(.3,.12,p.x)*step(.66,p.z); return vec3(clamp(.42+.55*(a-.5)+.5*(b-.5)+.3*s*p.w,0.,1.),.45*b+.3*a+.3*s,.7+.2*(b-.5)); }
 if(uL==14){ float w=fb(u,4.); float r=sin((u.y*14.+u.x*2.)*6.2831853+w*9.)*.5+.5; float g=vn(u,220.); return vec3(.5+.18*(r-.5)+.3*(w-.5)+.22*(g-.5),r*.5+.12*g,.6+.1*(g-.5)); }
 if(uL==15){ vec2 q=wp(u,9.,.05); vec4 a=wo(q,7.),b=wo(q+.3,17.),c=wo(q+.6,44.); float pa=sst(.0,.1,a.y)*(.55+.45*a.z),pb=sst(0.,.14,b.y)*(.35+.5*b.z),pc=sst(0.,.2,c.y)*.4*c.z; float h=max(max(pa*step(.45,a.w),pb*step(.25,b.w)),pc); float id=h==pc?c.z*.6+.1:(h==pb*step(.25,b.w)?b.z:a.z); float n=fb(u,26.); float tl=dot(vec2(a.z,b.z)-.5,fract(q*vec2(7.,17.))-.5); return vec3(clamp((.12+.62*id*sst(.1,.5,h)+.4*(n-.5)+.2*h),0.,1.),h*1.25+tl*.5+.2*n,.72); }
 if(uL==16){ vec4 a=wo(wp(u,14.,.03),18.),b=wo(wp(u+.4,16.,.03),30.),c=wo(u,5.); float la=sst(.7,.1,a.x),lb=sst(.7,.1,b.x)*.75; float h=max(la*(.5+.5*a.w),lb); float cl=1.-c.x; return vec3(clamp(.06+.5*(la*(.5+.5*a.w)>lb?a.z*.7+.3:b.z*.7)*sst(.12,.5,h)+.32*(cl-.4)+.12*h,0.,1.),h+.6*cl,.6); }
 if(uL==17){ vec2 q=wp(u,vec2(6.).x,.05); vec4 a=wo(q,vec2(13.,4.),.9); float r=sst(0.,.3,a.y); float n=fb(u,vec2(40.,8.)); return vec3(clamp(.12+.45*r+.5*(n-.5)+.15*a.z*r,0.,1.),r*.9+.4*n,.75); }
 if(uL==18){ float m=fb(u,4.),d=vn(u,vec2(80.,2.))*.6+vn(u+.2,vec2(160.,4.))*.4; float s=sst(.55,.9,d+.4*(m-.4)); vec4 p=wo(u,40.); float sp=sst(.3,.05,p.x)*step(.8,p.z)*.5; return vec3(clamp(.6-.25*s-.2*sp-.25*(m-.5),0.,1.),.5+.3*m,.5+.25*s+.2*sp+.35*(m-.5)); }
 { float t=.5,h=.5,g=1.; vec2 org=vec2(0.),sz=vec2(1.),c=vec2(0.); float al=1.; vec2 p=u; for(int i=0;i<6;i++){ vec2 k=c+float(i)*13.7; float ax=step(.5,h1(k+1.)); float sp=.3+.4*h1(k+5.); if(i<2) ax=float(i); vec2 l=(p-org)/sz; float x=ax>.5?l.y:l.x; float si=step(sp,x); if(ax>.5){ org.y+=si*sp*sz.y; sz.y*=mix(sp,1.-sp,si); } else { org.x+=si*sp*sz.x; sz.x*=mix(sp,1.-sp,si); } c=c*2.13+vec2(si+1.,ax+.5); if(i>2&&h1(c+3.)<.28) break; }
  vec2 l=p-org; vec2 d=min(l,sz-l); float e=min(d.x,d.y); float id=h1(c+17.); g=sst(.0015,.006,e); float bev=sst(.004,.016,e); float n=fb(u,12.); float gr=step(.72,id)*step(.4,fract((sz.x>sz.y?l.x:l.y)*48.))*sst(.012,.016,e); float sl=step(.86,h1(c+29.))*sst(.01,.014,e); t=.52+.4*(id-.5)+.2*(n-.5)-.2*gr-.3*sl; return vec3(clamp(mix(.05,t,g),0.,1.),bev*(.4+.45*id)-.25*gr-.2*sl+.05*n,.4+.3*(id-.5)+.3*(n-.5)); } }
void main(){ vec3 s=surf(v); o=vec4(s,1.); }`;
const VS = `out vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export class TextureLibrary {
  constructor(ctx, city, caps) { this.ctx = ctx; const u = ctx.env.u, r = ctx.renderer, low = ctx.quality.name === 'low', S = this.size = low ? 256 : 512;
    const gen = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uL: { value: 0 } }, vertexShader: VS, fragmentShader: GEN });
    const enc = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: VS, fragmentShader: `precision highp float; precision highp int; uniform highp sampler2D t; uniform float k; layout(location=0) out vec4 o; float H(ivec2 c){ return texelFetch(t,ivec2(int(mod(float(c.x),${S}.)),int(mod(float(c.y),${S}.))),0).g; } void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 s=texelFetch(t,c,0); vec2 g=vec2(H(c+ivec2(1,0))-H(c-ivec2(1,0)),H(c+ivec2(0,1))-H(c-ivec2(0,1)))*k; g/=sqrt(1.+dot(g,g)); o=vec4(clamp(s.r,0.,1.),g*.5+.5,clamp(s.b,0.,1.)); }` });
    const avg = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: VS, fragmentShader: `precision highp float; precision highp sampler2DArray; uniform highp sampler2DArray t; layout(location=0) out vec4 o; void main(){ o=textureLod(t,vec3(.5,.5,floor(gl_FragCoord.x)),12.); }` });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); q.frustumCulled = false; sc.add(q);
    const tmp = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt = this.rt = new THREE.WebGLArrayRenderTarget(S, S, LAYERS, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(low ? 2 : ctx.quality.name === 'med' ? 4 : 8, r.capabilities.getMaxAnisotropy()) });
    const o = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; const pass = (m, t, l) => { q.material = m; r.setRenderTarget(t, l || 0); r.render(sc, cam); };
    for (let i = 0; i < LAYERS; i++) { gen.uniforms.uL.value = i; pass(gen, tmp); enc.uniforms.t.value = tmp.texture; enc.uniforms.k.value = L[i][4] * 2.4 * S / 512; if (i === LAYERS - 1) rt.texture.generateMipmaps = true; pass(enc, rt, i); }
    const one = new THREE.WebGLRenderTarget(LAYERS, 1, { depthBuffer: false }); avg.uniforms.t.value = rt.texture; pass(avg, one); const px = new Uint8Array(LAYERS * 4); r.readRenderTargetPixels(one, 0, 0, LAYERS, 1, px); r.setRenderTarget(o); r.autoClear = ac;
    for (let i = 0; i < LAYERS; i++) { const m = Math.min(.9, Math.max(.1, px[i * 4] / 255)); u.uDetLo.value[i].set(...L[i][2], m); u.uDetHi.value[i].set(...L[i][3], L[i][1]); } this.mean = px;
    tmp.dispose(); one.dispose(); gen.dispose(); enc.dispose(); avg.dispose(); q.geometry.dispose(); u.uDetTex.value = rt.texture; u.uDetOn.value = 1; this.array = rt.texture;
    if (city) { const t = performance.now(); this.field = new (METRO ? WideField : CityField)(ctx, city); this.fieldMs = performance.now() - t; } }
  onSnapshot(p, c) { this.field?.onSnapshot(p, c); }
  onEvents(ev, n) { this.field?.onEvents(ev, n); }
  update(dt) { this.field?.update(dt); }
}
export { L as LAYER_TABLE };
