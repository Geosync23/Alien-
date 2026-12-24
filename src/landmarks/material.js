// The landmark uber-material: rigid part transforms from a data texture + procedural surfaces per material id (MAT in kit.js) + one TextureLibrary detail read.
import * as THREE from 'three';
export const PW = 64; // parts per texture row, 5 texels each: pos+scale, quat, pivot+broken, power/burn/heat, local burn centre+radius
const PARS = `uniform highp sampler2D uParts; vec3 qrot(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`;
const VERT = `int pi_=int(aUP.z+.5); ivec2 pc=ivec2((pi_%${PW})*5,pi_/${PW}); vec4 T0=texelFetch(uParts,pc,0),T1=texelFetch(uParts,pc+ivec2(1,0),0),T2=texelFetch(uParts,pc+ivec2(2,0),0),T3=texelFetch(uParts,pc+ivec2(3,0),0),T4=texelFetch(uParts,pc+ivec2(4,0),0);
 vL=p; int id=int(aCol.a*255.+.5); if(id==24){ float k=aUP.x; float t=uTime*5.; p+=n*(sin(k*1.1-t+aUP.y*.4)*.18+sin(k*2.3-t*1.7)*.07)*min(k,6.)*.35; }
 wp=T0.xyz+qrot(T1,(p-T2.xyz)*T0.w); wn=qrot(T1,n); if(T0.w<=.001) kill=true; vC=vec4(aCol.rgb*aCol.rgb,float(id)); vX=aFx; vU=vec3(aUP.xy,float(pi_)); vS=vec4(T3.xyz,T2.w); vH=T4;`;
const FPARS = `
float lin(float d,float w,float fw){ return clamp((w*.5-abs(d))/fw+.5,0.,1.)*min(1.,w/fw); }
vec3 bumpN(vec3 N,vec3 P,float h,float k){ vec3 dx=dFdx(P),dy=dFdy(P); vec3 r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*N-k*g); }
float crack(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 q=o+vec2(hash21(i+o),hash21(i+o+17.))-f; float d=dot(q,q); if(d<a){ b=a; a=d; } else b=min(b,d); } return sqrt(b)-sqrt(a); }
vec3 hsv(float h,float s,float v){ return v*mix(vec3(1.),clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.),s); }
// blocks: returns (joint mask, id hash, height)
vec3 courses(vec2 u,vec2 b,float j,float fw){ float r=floor(u.y/b.y); vec2 q=vec2(u.x/b.x+.5*mod(r,2.),u.y/b.y); vec2 f=(fract(q)-.5)*b, e=b*.5-abs(f); float fade=smoothstep(b.y*.6,b.y*.12,fw); float d=min(e.x,e.y); float m=1.-smoothstep(j*.4,j+fw*.7,d); return vec3(m*fade,mix(.5,hash21(floor(q)+3.7),fade),smoothstep(0.,j*2.2,d)*fade); }
// animated LED artwork: abstract motion graphics, no text or logos
vec3 led(vec2 u,vec2 sz,float sd,float fw,float tm){ vec2 p=u/sz; float T=tm*.22+sd*3.7, k=floor(T), f=fract(T); float s=fract(sin(k*12.98+sd*78.2)*43758.5); vec3 a=hsv(s,.75,1.),b=hsv(s+.35,.9,1.),c=vec3(0.); float w=smoothstep(0.,.08,f); vec2 q=(p-.5)*vec2(sz.x/sz.y,1.);
 if(s<.2){ float r=length(q-vec2(.2*sin(tm*.6),0.)); c=mix(b*.1,a,smoothstep(.02,.0,abs(fract(r*4.-tm*.5)-.5)-.18)); }
 else if(s<.4){ float h=.0; for(int i=0;i<3;i++){ float fi=float(i); h+=smoothstep(.06,.0,abs(q.y-.22*sin(q.x*(2.5+fi)+tm*(.8+fi*.4)+fi*2.)*(.6+.3*fi)))*(.6+.2*fi); } c=b*.07+a*h; }
 else if(s<.6){ vec2 g=floor(p*vec2(9.*sz.x/sz.y*.7,6.)); float h=hash21(g+k); c=mix(a,b,h)*step(.35,hash21(g+floor(tm*1.5+h*3.)))*.9; }
 else if(s<.8){ float y=p.y+.08*sin(p.x*9.+tm); vec3 sky=mix(b*.8,a,p.y); float sun=smoothstep(.17,.15,length(q-vec2(.1,.12))); c=mix(sky*.6,vec3(1.,.8,.5)*1.3,sun*min(1.,step(.4,fract(p.y*16.+.3))+step(.6,p.y))); c=mix(c,vec3(.02,.03,.08),step(y,.32)); c+=a*.5*step(y,.32)*smoothstep(.12,.0,abs(fract(p.y*14.+tm*.4)-.5))*(1.-p.y*2.); }
 else { float d=abs(q.x+q.y*.6-fract(tm*.18)*3.+1.5); c=mix(b*.16,a,smoothstep(.45,.4,d))+vec3(1.)*smoothstep(.05,.03,abs(d-.52)); }
 float px=.16; float gr=smoothstep(px*.6,px*.12,fw); vec2 g=abs(fract(u/px)-.5); c*=mix(.8,1.35*smoothstep(.5,.28,max(g.x,g.y)),gr); c*=.86+.14*sin(u.y*2.+tm*9.)*gr; return c*w; }
`;
const SURF = `int id=int(vC.a+.5); vec3 a=vC.rgb; float gl=vX.y; vec2 u=vU.xy; vec2 fw2=fwidth(u); float fw=max(fw2.x,fw2.y)+1e-4; float D=length(uCam-wpos); float pw=vS.x, burn=vS.y, heat=vS.z, brk=vS.w; float sd=floor(hash11(floor(vU.z+.5)+.5)*64.)/64.; s.rough=mix(.92,.12,gl); s.metal=vX.w; float h=0.,hk=0.; float nf=smoothstep(260.,30.,D); float bn=fbm2(u*.31+sd*17.); float up=clamp(s.normal.y,0.,1.); vec3 em=vec3(0.); float nite=.25+uNight*1.2;
 float emi=vX.x*vX.x*12.; int lay=TX_CONCRETE; vec2 duv=u*.33; float dk_=0.;
 if(id==1||id==2||id==3||id==18||id==29||id==26){ // masonry family
  if(id==1){ vec3 c=courses(u,vec2(1.7,.85)*(1.+vX.z),.05,fw); a*=.84+.32*c.y; a*=1.-.42*c.x; h=c.z*.03; hk=1.; lay=TX_PLASTER; dk_=.8; }
  else if(id==2){ float ve=abs(noise2(u*.55+bn*2.)-.5); a*=.93+.1*bn; a=mix(a,a*.7,smoothstep(.035,.0,ve)*.35*nf); lay=TX_CONCRETE_STAIN; duv=u*.16; dk_=.45; s.rough=mix(.7,.35,gl); }
  else if(id==3){ vec2 g=vec2(2.4,3.2); vec2 e=abs(fract(u/g)-.5)*g; float j=max(lin(e.x-g.x*.5,.05,fw),lin(e.y-g.y*.5,.05,fw)); a*=1.-.22*j; float hole=smoothstep(.09,.05,length(abs(e)-vec2(.6,.9)))*nf; a*=1.-.35*hole; h=-hole*.03-j*.02; hk=nf; dk_=.9; }
  else if(id==29){ lay=TX_PAVING; duv=u/2.4; dk_=1.; s.rough=.75; }
  else if(id==26){ lay=TX_BRICK; duv=u/1.44; dk_=1.; }
  else { lay=TX_RUBBLE; duv=u*.25; dk_=1.1; float r=noise2(u*1.3)+noise2(u*3.7)*.5; a*=.7+.35*r; h=r*.18; hk=1.; float bar=lin(fract(u.x*.9+r*.1)-.5,.05,fw)*step(.55,noise2(u*.8)); a=mix(a,vec3(.16,.07,.035),bar); s.rough=1.; }
  float st=noise2(vec2(u.x*1.1,u.y*.09+sd*9.)); a*=mix(1.,.58,smoothstep(.52,.86,st)*(1.-up)*(id==29?0.:1.)); a*=.8+.36*bn; a=mix(a,a*vec3(.82,.95,.7)*.8,up*.35*smoothstep(.45,.7,bn)); if(s.normal.y<-.3) a*=.6; }
 else if(id==4||id==21||id==28){ // painted steel, tank plate, hazard stripes
   lay=TX_RUST; duv=u*.4; dk_=.45*(1.-gl*.6); if(id==28){ float k=smoothstep(-fw,fw,abs(fract(u.y/(vX.z*20.+1.))-.5)*(vX.z*20.+1.)-(vX.z*20.+1.)*.25); a=mix(a,vec3(.62,.6,.55),k); dk_=.2; gl=.85; }
  float ch=smoothstep(.62,.74,noise2(u*1.9+sd*31.)*.6+bn*.45); ch*=1.-.6*gl; if(id==21){ vec2 g=vec2(3.6,2.4); float r=floor(u.y/g.y); vec2 q=vec2(u.x/g.x+.5*mod(r,2.),u.y/g.y); vec2 e=abs(fract(q)-.5)*g; float j=max(lin(e.x-g.x*.5,.06,fw),lin(e.y-g.y*.5,.06,fw)); a*=1.-.3*j; h=-j*.02; hk=1.; ch*=.7; a*=.92+.16*hash21(floor(q)); }
  float st=smoothstep(.55,.85,noise2(vec2(u.x*2.3,u.y*.12+sd*7.))); a*=.85+.25*bn; a=mix(a,vec3(.17,.065,.028)*(.6+.8*noise2(u*7.)),clamp(ch*.75+st*.3,0.,.85)*(1.-gl*.7)); s.rough=mix(s.rough,.9,ch); }
 else if(id==5){ lay=TX_PANEL; duv=u*.25; dk_=.6; a*=.8+.35*noise2(vec2(u.x*3.,u.y*22.))*nf+.12*(1.-nf); s.metal=max(s.metal,.55); if(gl>.45){ dk_=.25; a=mix(a,vX.w>=0.?a/(.85+.0001)*.85:a,1.); } }
 else if(id==6){ float g=vX.z*12.+.6; vec2 q=u/vec2(g,g*1.35); vec2 e=abs(fract(q)-.5)*vec2(g,g*1.35); float m=max(lin(e.x-g*.5,.14,fw),lin(e.y-g*.675,.14,fw)); float hh=hash21(floor(q)+floor(sd*50.)); a=mix(a,vec3(.12,.12,.11),m); s.rough=mix(.06,.6,m); lay=TX_GLASS; duv=u*.2; dk_=.8; s.normal=normalize(s.normal+(1.-m)*(vec3(hh,hash21(floor(q)+7.),hash21(floor(q)+13.))-.5)*.05); float lit=step(1.-vX.x,hh); em=vec3(1.5,.88,.4)*lit*(1.-m)*nite*(.5+.8*hash21(floor(q)+21.))*pw*(.7+.5*noise2(u*2.)); emi=0.; if(brk>.5&&hh>.35){ a=vec3(.015); s.rough=1.; em*=0.; } }
 else if(id==7){ float w=.24,r=floor(u.x/w); float yy=u.y/3.6+hash11(r)*.9; vec2 e=vec2(abs(fract(u.x/w)-.5)*w,abs(fract(yy)-.5)*3.6); float fade=smoothstep(.3,.06,fw); float j=max(lin(e.x-w*.5,.022,fw),lin(e.y-1.8,.022,fw))*fade; a*=mix(1.,.62+.75*hash11(r*1.7+floor(yy)*5.),fade); lay=TX_BARK; duv=u*vec2(.8,.25)+vec2(hash11(r),0.); dk_=.55; a*=1.-.7*j; h=-j*.02; hk=1.; a=mix(a,vec3(.2,.19,.17),up*.35); s.rough=.86; }
 else if(id==8){ float w=.9; float j=lin(abs(fract(u.x/w)-.5)*w-w*.5,.05,fw); float k=smoothstep(.35,.75,bn+noise2(u*vec2(2.,.2))*.35); a=mix(vec3(.13,.07,.035),a,.35+.65*k); a*=1.-.3*j; a=mix(a,a*1.35,noise2(vec2(u.x*2.6,u.y*.22))*.5); h=j*.03; hk=1.; s.rough=.7; lay=TX_CONCRETE_STAIN; duv=u*.2; dk_=.5; }
 else if(id==9){ a*=.8+.3*bn; s.metal=.85; s.rough=.26+.2*bn; }
 else if(id==10){ em=led(u,max(vec2(vX.y,vX.z)*64.,vec2(1.)),floor(vX.w*255.+.5)*.37,fw,uTime)*2.1*(.55+uNight*.8)*pw; a=vec3(.012); s.rough=.35; if(pw<1.&&pw>0.){ em*=step(.4,hash21(vec2(floor(u.y*1.5),floor(uTime*18.)))); em+=vec3(.0,.5,.9)*step(.93,hash21(vec2(floor(u.y*4.),floor(uTime*24.)))); } emi=0.; }
 else if(id==11){ em=a*emi*nite*pw; emi=0.; s.rough=.4; }
 else if(id==12){ float ph=fract(uTime*.55-vX.z); float k=.18+1.*smoothstep(.55,1.,ph)+.35*step(.5,fract(uTime*.09)); em=mix(a,hsv(fract(vX.z*.6+uTime*.05),.75,1.),vX.y)*emi*nite*k*pw*.6; emi=0.; }
 else if(id==13){ float r=lin(abs(fract(u.x/2.4)-.5)*2.4-1.2,.05,fw); a*=.86+.24*noise2(u*.9)-.2*r; h=noise2(u*vec2(.8,.5))*.09; hk=1.; s.rough=.95; float bk=max(dot(-s.normal,uSunDir),0.); s.emissive+=a*uSunColor*bk*.22; }
 else if(id==14){ lay=TX_ASPHALT_CRACK; duv=u/6.; dk_=.9; a*=.85+.3*bn; a=mix(a,vec3(.02),smoothstep(.62,.8,noise2(u*vec2(.5,.05)))*.45); s.rough=.9; }
 else if(id==15){ lay=TX_ASPHALT; duv=u/3.; dk_=.7; a=mix(a,vec3(.08),smoothstep(.6,.75,noise2(u*5.))*.5); }
 else if(id==16){ float w1=noise2(u*1.3+uTime*vec2(.5,.8)),w2=noise2(u*2.9-uTime*vec2(1.1,.6)),w3=noise2(u*7.+uTime*vec2(1.9,-2.3)); h=(w1*.09+w2*.045+w3*.02*nf)*(1.+vX.z*3.); hk=1.; a=mix(a,a*1.8,w1*w2); float fo=smoothstep(.62,.8,w2*.6+w3*.5+vX.z*.3); a=mix(a,vec3(.55,.6,.62),fo*vX.z*1.6); s.rough=.08+fo*.5; em=vec3(.12,.42,.5)*vX.x*nite*(.6+w1)*pw; emi=0.; }
 else if(id==17){ lay=TX_FOLIAGE; duv=u*.5; dk_=1.2; a*=.7+.6*bn; s.normal=normalize(s.normal+vec3(noise2(u*4.)-.5,.35,noise2(u*4.+9.)-.5)*.9); s.emissive+=a*uSunColor*.1*(.3+pow(max(dot(normalize(wpos-uCam),uSunDir),0.),3.)); s.rough=.85; }
 else if(id==19){ float dk=3.1,wn=2.6; vec2 q=u/vec2(wn,dk); vec2 f=fract(q); float k=step(.5,vX.z); float win=step(.18,f.x)*step(f.x,.82)*step(.24,f.y)*step(f.y,.8); float wf=smoothstep(1.4,.35,fw); float hh=hash21(floor(q)+sd*40.); float pl=lin(fract(u.y/dk)*dk-.06,.12,fw)*.35; a*=.9+.12*bn; a*=1.-pl; a*=mix(1.,.72,smoothstep(.6,.9,noise2(vec2(u.x*1.3,u.y*.1)))*(1.-up)); lay=TX_PANEL; duv=u*.2; dk_=.25; if(k>.5){ float ww=mix(.36,win,wf); a=mix(a,vec3(.025,.035,.05),ww*.92); s.rough=mix(.5,.1,ww); em=vec3(1.5,.92,.48)*ww*mix(.42,step(.52,hh),wf)*nite*.9*pw; } emi=0.; }
 else if(id==20){ lay=TX_CORRUGATED; duv=u*.5; dk_=1.; a*=.85+.25*bn; a=mix(a,vec3(.19,.075,.035),smoothstep(.55,.8,noise2(vec2(u.x*1.4,u.y*.25+sd*5.))*.7+bn*.35)*.7); s.rough=.6; }
 else if(id==22){ vec2 f=fract(u); float w=max(vX.z,.05)*1.1+.03; float af=max(fw2.x,fw2.y); float d=min(abs(f.x-f.y),abs(f.x+f.y-1.)); d=min(d,min(min(f.x,1.-f.x)*.8,min(f.y,1.-f.y))); if(d>w*.5+af*.25) discard; }
 else if(id==23){ vec2 q=u; float r=length(q); float am=atan(q.x,q.y); float tk=smoothstep(.10,.06,abs(fract(am/6.2832*12.+.5)-.5))*step(.74,r)*step(r,.92)+smoothstep(.16,.1,abs(fract(am/6.2832*60.+.5)-.5))*step(.87,r)*step(r,.92); vec3 fc=vec3(.95,.86,.66)*(.55+.45*smoothstep(1.,.2,r)); float ink=clamp(tk+smoothstep(.02,.0,abs(r-.95))+smoothstep(.015,.0,abs(r-.7))*.6,0.,1.); em=fc*(1.-ink*.95)*1.35*nite*pw; a=fc*.5*(1.-ink); emi=0.; if(r>1.) a=vec3(.05); }
 else if(id==24){ a*=.9+.35*sin(u.x*1.1-uTime*5.+u.y*.4)*.5; s.rough=.9; s.emissive+=a*uSunColor*.12; }
 else if(id==25){ float b=pow(max(0.,sin(uTime*2.1+vX.z*6.283)),6.); em=a*(.3+b*3.2)*emi*(.5+uNight)*pw; emi=0.; }
 else if(id==27){ float c1=noise2(u*.55+sd*5.),c2=noise2(u*.9+31.); a=mix(a,a*.42,step(.55,c1)); a=mix(a,a*vec3(1.6,1.35,.95),step(.6,c2)); lay=TX_PLASTER; dk_=.5; s.rough=.92; }
 else if(id==30){ lay=TX_DIRT; dk_=1.; a*=.75+.5*bn; }
 else if(id==31){ if(a.g>a.r*1.1){ if(noise2(u*1.6)<.36) discard; a*=.55+.9*noise2(u*2.7+4.); s.rough=1.; } else { vec2 g=abs(fract(vec2(u.x+u.y,u.x-u.y)*2.6)-.5)*.38; float mf=smoothstep(.3,.06,fw); if(max(step(.155,max(g.x,g.y)),1.-mf)*step(mix(.72,-1.,mf),hash21(floor(gl_FragCoord.xy)))<.5) discard; s.metal=.6; s.rough=.5; } }
 else { a*=.86+.22*bn; lay=TX_PLASTER; dk_=.35; }
 if(emi>0.) em+=a*emi*nite*pw;
 s.albedo=a; detail(s,lay,duv,dk_); a=s.albedo;
 if(hk>0.&&D<420.) s.normal=bumpN(s.normal,wpos,h*hk*smoothstep(420.,120.,D),1.);
 // damage: soot from fire, cracks and exposed dust on broken masonry
 if(burn>0.){ if(vH.w<900.) burn*=smoothstep(1.,.35,length(vL-vH.xyz)/max(vH.w,.1)+(bn-.5)*.5); float n=noise2(u*.8+sd*9.)*.6+noise2(u*2.7)*.4; float k=clamp(burn*1.5-n*.8,0.,1.); a=mix(a,vec3(.018,.016,.015),k*.93); s.rough=mix(s.rough,.95,k); s.metal*=1.-k; em*=1.-k; em+=vec3(3.2,.6,.07)*heat*smoothstep(.35,.9,burn)*smoothstep(.6,.86,noise2(u*1.7+sd*3.)*.7+n*.35)*(.6+.4*sin(uTime*2.+n*20.)); }
 if(brk>.5&&(id==1||id==2||id==3||id==26)){ vec2 cu=u+(vec2(noise2(u*1.7),noise2(u*1.7+9.))-.5)*.5; float c=crack(cu*.28+sd*11.); a*=1.-.65*smoothstep(.028+fw*.4,.0,c)*step(.42,noise2(u*.23+sd*7.))*smoothstep(1.2,.2,fw); a=mix(a,vec3(.42,.38,.33),smoothstep(.5,.75,noise2(u*.7+5.))*.4*(up*.6+.4)); }
 s.albedo=a; s.emissive+=em; s.ao=s.normal.y<-.5?.6:1.; s.scorch=(brk>.5?.35:.8)*(.15+.85*smoothstep(.2,.7,s.normal.y))*smoothstep(7.,2.,vL.y);`;
export function landmarkMaterials(ctx, tex) { const uniforms = { uParts: { value: tex } }, base = { env: ctx.env, attributes: 'in vec4 aCol,aFx; in vec3 aUP;', varyings: 'vec4 vC; vec4 vX; vec3 vU; flat vec4 vS; flat vec4 vH; vec3 vL;', vertexPars: PARS, vertex: VERT, fragmentPars: FPARS, uniforms };
  const solid = ctx.makeWorldMaterial({ ...base, name: 'landmark', surface: SURF, depthDiscard: `int id=int(vC.a+.5); if(id==22){ vec2 f=fract(vU.xy); float w=max(vX.z,.05)*1.3+.03; float d=min(abs(f.x-f.y),abs(f.x+f.y-1.)); if(d>w*.5) discard; }` });
  const glass = ctx.makeWorldMaterial({ ...base, name: 'landmark-glass', side: THREE.DoubleSide, scorch: false, surface: `vec3 V=normalize(uCam-wpos); vec2 q=vU.xy/1.6; vec3 j=vec3(hash21(floor(q)),hash21(floor(q)+5.),hash21(floor(q)+9.))-.5; s.normal=normalize(s.normal+j*.07); float f=pow(1.-abs(dot(V,s.normal)),3.); s.albedo=vC.rgb*.3; s.rough=.04; float dirt=noise2(vU.xy*.7)*.5+noise2(vU.xy*3.)*.2; s.alpha=clamp(.13+f*.6+dirt*.1,0.,.9); s.emissive=vec3(1.,.7,.35)*uNight*.10*vS.x; if(vS.w>.5&&hash21(floor(q)+floor(vU.z))>.3) discard; if(vS.y>0.&&hash21(floor(q)+3.)<vS.y*1.2) discard;` });
  glass.transparent = true; glass.depthWrite = false; return { solid, glass, uniforms }; }
