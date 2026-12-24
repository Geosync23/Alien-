// Shared GLSL for everything that touches the ground: height texture, street distance field, surface look.
import { WORLD, HALF, TERRAIN_N, MASK_N, METRO } from '../shared/const.js'; import { RURAL_GLSL } from './rural/look.js'; const TN = TERRAIN_N - 1, H = HALF + '.', C16 = WORLD / 16;
export const HEIGHT_GLSL = `uniform highp sampler2D uH;
float gH(ivec2 c){ return texelFetch(uH,clamp(c,ivec2(0),ivec2(${TN})),0).r; }
float groundH(vec2 w){ vec2 f=clamp((w+${H})/8.,0.,${TN - 1}.999); ivec2 i=ivec2(f); f-=vec2(i); float a=gH(i),d=gH(i+ivec2(1,1)); return f.x>f.y? a+(gH(i+ivec2(1,0))-a)*f.x+(d-gH(i+ivec2(1,0)))*f.y : a+(gH(i+ivec2(0,1))-a)*f.y+(d-gH(i+ivec2(0,1)))*f.x; }
float groundD(vec2 w){ vec2 f=clamp((w+${H})/8.,0.,${TN - 1}.999); ivec2 i=ivec2(f); f-=vec2(i); return mix(mix(texelFetch(uH,i,0).g,texelFetch(uH,i+ivec2(1,0),0).g,f.x),mix(texelFetch(uH,i+ivec2(0,1),0).g,texelFetch(uH,i+ivec2(1,1),0).g,f.x),f.y); }
`;
export const STREET_GLSL = `uniform highp sampler2D uSeg; uniform highp usampler2D uCell; uniform highp sampler2D uAux;
${METRO ? `// big maps: one R32UI list. 3 words per 16 m cell (offset<<5|count, then 4x4 look classes of 4 bits), followed by the street ids of all cells
uint cellI(int i){ return texelFetch(uCell,ivec2(i&2047,i>>11),0).r; }
uint lookAt(ivec2 lc){ int s=(lc.y&3)*4+(lc.x&3); return (cellI(((lc.y>>2)*${C16}+(lc.x>>2))*3+1+(s>>3))>>uint((s&7)*4))&15u; }` : ''}
struct St{ float road,pave,path,pk,u,v,hw,ta,tb,len,lanes; vec2 dir; };
void street(vec2 p, out St s){ s.road=99.; s.pave=99.; s.path=99.; s.pk=0.; s.u=0.; s.v=0.; s.hw=0.; s.ta=0.; s.tb=0.; s.len=1.; s.lanes=1.; s.dir=vec2(1.,0.); float d2=99.; ivec2 c=ivec2(floor((p+${H})/16.)); if(c.x<0||c.y<0||c.x>${C16 - 1}||c.y>${C16 - 1}) return;
 ${METRO ? `int h_=(c.y*${C16}+c.x)*3; uint hd_=cellI(h_); int cn=int(hd_&31u),co=int(hd_>>5u); { for(int k=0;k<cn;k++){ uint id=cellI(co+k);` : 'for(int k=0;k<4;k++){ uvec4 q=texelFetch(uCell,ivec2(c.x*4+k,c.y),0); if(q.x==0u) break; for(int j=0;j<4;j++){ uint id=j==0?q.x:j==1?q.y:j==2?q.z:q.w; if(id==0u) break; id-=1u;'} ivec2 o=ivec2(int(id%256u)*4,int(id/256u)); vec4 A=texelFetch(uSeg,o,0),B=texelFetch(uSeg,o+ivec2(1,0),0); vec2 e=p-A.xy; float t=dot(e,A.zw); float l=B.x; float tc=clamp(t,0.,l); float d=length(e-A.zw*tc);
   if(B.w>8.){ float pd=d-B.y; if(pd<s.path){ s.path=pd; s.pk=B.z; } continue; } float r=d-B.y; if(r<s.road){ if(abs(dot(A.zw,s.dir))<.85) d2=s.road; s.road=r; vec4 C=texelFetch(uSeg,o+ivec2(2,0),0); s.u=t; s.v=e.x*A.w-e.y*A.z; s.hw=B.y; s.len=l; s.ta=C.x; s.tb=C.y; s.lanes=B.w; s.dir=A.zw; } else if(abs(dot(A.zw,s.dir))<.85) d2=min(d2,r); s.pave=min(s.pave,r-B.z); } }
 const float R=4.; if(s.road>-.01&&s.road<R&&d2<R){ float f=R-length(vec2(R-s.road,R-d2)); if(f<s.road){ s.pave+=f-s.road; s.road=f; } } }
float gCls=0.; // detail class of the last surfaceLook(): 1 asphalt 2 cracked asphalt 3 concrete 4 stained concrete 5 grass 6 dirt 7 sand 8 gravel
float ln(float d,float w,float fw){ return clamp((w*.5-abs(d))/fw+.5,0.,1.)*min(1.,w/fw); }
float edge(float d,float fw){ return clamp(-d/fw+.5,0.,1.); }
float tileLine(vec2 q,vec2 sz,float w,float fw){ vec2 g=abs(fract(q/sz+.5)-.5)*sz; return max(ln(g.x,w,fw),ln(g.y,w,fw)); }
vec4 lookCol(int L, vec2 p, float fw){ float n=fbm2(p*.045), m=noise2(p*.9), f=fw<.25?noise2(p*7.):.5; vec3 c; float r=.92; vec3 gr=mix(vec3(.075,.105,.03),vec3(.135,.135,.045),smoothstep(.3,.7,n))*(.72+.32*m+.28*f);
 if(L==0){ c=mix(vec3(.2,.185,.165),vec3(.27,.25,.22),n)*(.85+.2*m+.1*f); float gl=tileLine(p+n*2.,vec2(3.4),.08,fw); c*=1.-.35*gl; c=mix(c,gr,smoothstep(.55,.72,noise2(p*.13)+.15*m)*.8); }
 else if(L==1){ c=mix(vec3(.23,.215,.2),vec3(.3,.28,.255),noise2(floor(p/1.6)*3.1))*(.88+.16*m); c*=1.-.4*tileLine(p,vec2(1.6),.05,fw); c*=1.-.25*smoothstep(.5,.8,n); }
 else if(L==2||L==4){ c=gr; if(L==4){ c=mix(c,vec3(.17,.12,.075),smoothstep(.62,.75,noise2(p*.21+3.))*.65); float h=noise2(floor(p/23.)+.5); c*=.8+.45*h; } }
 else if(L==3){ vec2 q=p*mat2(.8,.6,-.6,.8); float k=mod(floor(q.x/2.4)+floor(q.y/2.4),2.); c=mix(vec3(.33,.28,.225),vec3(.25,.205,.165),k*step(.45,noise2(floor(q/9.6)*1.7)))*(.86+.2*m); c*=1.-.35*tileLine(q,vec2(1.2),.05,fw); r=.72; }
 else if(L==5){ c=mix(vec3(.15,.135,.12),vec3(.23,.2,.17),n)*(.8+.3*m); c=mix(c,vec3(.06),smoothstep(.62,.8,noise2(p*.31))*.6); c*=1.-.4*tileLine(p,vec2(7.),.12,fw); float y=ln(mod(p.x+p.y,28.)-14.,.2,fw)*step(.5,noise2(p*.03)); c=mix(c,vec3(.5,.36,.05),y*.6); }
 else if(L==6){ c=mix(vec3(.46,.37,.25),vec3(.54,.45,.32),n)*(.9+.12*m+.08*f); }
 else if(L==7){ c=mix(vec3(.05,.07,.025),vec3(.16,.13,.08),smoothstep(.35,.7,n))*(.7+.5*m); }
 else if(L==8){ c=gr*(.95+.28*step(.5,fract((p.x*.8+p.y*.6)/12.))); vec2 q=vec2(p.x*.8+p.y*.6,-p.x*.6+p.y*.8); vec2 g=abs(mod(q,vec2(76.,120.))-vec2(38.,60.)); float w=max(ln(g.x-32.,.14,fw)*step(g.y,52.),ln(g.y-52.,.14,fw)*step(g.x,32.)); w=max(w,ln(g.y,.14,fw)*step(g.x,32.)); w=max(w,ln(length(g)-9.,.14,fw)); c=mix(c,vec3(.75),w); }
 else if(L==9){ c=vec3(.085,.082,.082)*(.8+.35*n+.12*m); }
 else c=vec3(.13,.12,.09)*(.7+.5*m); return vec4(c,r); }
${METRO ? RURAL_GLSL : ''}
// full surface look at a ground point: rgb albedo, a roughness. fw = pixel footprint in metres
vec4 surfaceLook(vec2 p, float fw){ St s; street(p,s); bool ctry=s.road-s.pave<1., cob=s.hw<5.1&&s.hw>3.9; vec2 jp=p+(vec2(noise2(p*.31),noise2(p*.31+9.))-.5)*4.5; ivec2 lc=clamp(ivec2((jp+${H})/4.),ivec2(0),ivec2(${MASK_N - 1})); uint lk=${METRO ? 'lookAt(lc)' : 'uint(texelFetch(uAux,lc,0).b*255.+.5)'}; int L_=int(lk); gCls=L_==0||L_==5?4.:L_==1||L_==3?3.:L_==2||L_==4||L_==8?5.:L_==6?7.:L_==7?6.:L_==9?1.:0.; vec4 c=s.pave<-fw*2.-.2?vec4(.1,.1,.1,.9):${METRO ? 'L_==11?ruralLook(p,fw):' : ''}lookCol(L_,p,fw);
 if(s.path<fw+1.&&s.pk>.5){ vec3 g=s.pk>1.5?vec3(.13,.125,.12)*(.8+.4*noise2(p*.8)):mix(vec3(.3,.28,.25),vec3(.36,.335,.3),noise2(floor(p/2.2)))*(.8+.3*noise2(p*1.1)); c.rgb=mix(c.rgb,g,edge(s.path,fw)); if(s.path<0.) gCls=s.pk>1.5?1.:3.; }
 else if(s.path<fw+1.){ if(s.path<0.) gCls=8.; vec3 g=mix(vec3(.36,.29,.2),vec3(.44,.37,.27),noise2(p*.6))*(.85+.2*noise2(p*9.)); float rim=ln(s.path,.22,fw); c.rgb=mix(c.rgb,g,edge(s.path+(noise2(p*2.)-.5)*.2,fw)); c.rgb=mix(c.rgb,vec3(.2,.18,.15),rim*.7); }
 if(s.pave<fw&&ctry){ float a=edge(s.pave-.5+(noise2(p*.8)-.5)*1.2,fw); if(a>.5) gCls=8.; c.rgb=mix(c.rgb,mix(vec3(.2,.17,.12),vec3(.12,.125,.05),noise2(p*.5))*(.8+.35*noise2(p*3.)),a*.85); }
 else if(s.pave<fw){ if(s.pave<0.) gCls=3.; vec2 q=vec2(s.u,s.v); float a=edge(s.pave,fw); vec3 w=mix(vec3(.25,.235,.215),vec3(.32,.3,.275),noise2(floor(q/vec2(1.5,.9))*2.7))*(.85+.2*noise2(p*.7)); w*=1.-.42*tileLine(q,vec2(1.5,.9),.035,fw); w*=1.-.3*smoothstep(.6,.85,noise2(p*.17+5.)); w=mix(w,vec3(.44,.42,.39)*(.85+.2*noise2(p*1.3)),edge(abs(s.road-.17)-.17,fw)); w*=1.-.5*ln(s.road-.36,.05,fw);
  if(cob){ vec2 k=p*mat2(.8,.6,-.6,.8)/vec2(.62,.42); k.x+=mod(floor(k.y),2.)*.5; vec2 kf=abs(fract(k)-.5)*vec2(.62,.42); vec3 st=mix(vec3(.27,.235,.195),vec3(.37,.33,.28),hash21(floor(k)))*(.8+.3*noise2(p)); st*=1.-.5*max(ln(kf.x-.31,.04,fw),ln(kf.y-.21,.04,fw)); w=mix(st,w,edge(s.road-.34,fw)); }
  float ta_=min(s.ta>0.?abs(s.u-s.ta-1.8):99.,s.tb>0.?abs(s.len-s.tb-s.u-1.8):99.); if(s.hw>5.4&&s.len>24.&&ta_<1.5&&s.road<1.35&&s.road>.45){ vec2 k=abs(fract(q/.3)-.5); w=mix(w,vec3(.5,.36,.06)*(.75+.3*noise2(p*3.))*(fw<.05?1.+.35*smoothstep(.3,.2,length(k)):1.),edge(s.road-1.3,fw)*edge(.5-s.road,fw)*edge(ta_-1.45,fw)); }
  float rg=.85; float dg=smoothstep(.62,.8,noise2(p*.4+2.)); w*=1.-.18*dg; if(fw<.06){ vec2 gc=floor(p/.55); float gh=hash21(gc); if(gh>.93){ vec2 gq=fract(p/.55)-.5; w=mix(w,vec3(.07),smoothstep(.09,.05,length(gq+(gh-.96)*6.))*.7); } } c=mix(c,vec4(w,rg),a); }
 if(s.road<fw){ if(s.road<0.) gCls=cob?3.:fract(dot(s.dir,vec2(7.3,3.9)))>.6?2.:1.; float a=edge(s.road,fw); float n=fbm2(p*.07),m=noise2(p*2.3); vec3 as=mix(vec3(.052,.051,.053),vec3(.092,.088,.086),n)*(.86+.24*m); if(fw<.12) as*=.8+.4*hash21(floor(p*22.)); // aggregate
  float av=abs(s.v), lw=s.hw/(s.lanes+.55); float tr=abs(abs(mod(av,lw)-lw*.5)-.85); as*=1.+.16*smoothstep(.5,.1,tr); as*=1.-.22*smoothstep(.45,.0,abs(mod(av,lw)-lw*.5))*n; // tyre polish, oil line
  vec2 pc=floor(vec2(s.u,s.v)/vec2(7.,2.6)); float ph=hash21(pc+floor(s.dir*37.)); if(ph>.88){ vec2 pf=abs(fract(vec2(s.u,s.v)/vec2(7.,2.6))-.5)*vec2(7.,2.6); float pe=max(pf.x-2.6,pf.y-1.05); as=mix(as,vec3(.04)+.03*ph*m,edge(pe,fw)*.75); as=mix(as,vec3(.02),ln(pe,.07,fw)*.6); }
  float ck=abs(noise2(p*.55+n*3.)-.5); as*=1.-.5*ln(ck,.012,max(fw*.6,.004))*step(.5,n+.1*m); as*=1.-.35*smoothstep(-.7,0.,s.road); // cracks, gutter grime
  if(cob){ vec2 k=vec2(s.u/.24,s.v/.15); k.x+=mod(floor(k.y),2.)*.5; float hh=hash21(floor(k)); vec2 kf=abs(fract(k)-.5); vec3 cb=mix(vec3(.1,.092,.085),vec3(.19,.175,.16),hh)*(.8+.4*n); float gp=smoothstep(.36,.5,max(kf.x,kf.y)); cb*=1.-.65*gp*smoothstep(.12,.04,fw); as=mix(cb,as,step(.985,noise2(p*.05))*.5); as*=1.-.35*smoothstep(-.6,0.,s.road); }
  float ends=min(s.u-s.ta,s.len-s.tb-s.u); float mk=0.; vec3 mc=vec3(.62,.6,.55); float wear=.55+.45*smoothstep(.25,.6,noise2(p*1.9)+.25*m);
  bool jA=s.ta>0.,jB=s.tb>0.; float ua=s.u-s.ta, ub=s.len-s.tb-s.u; float zA=jA?ua:99., zB=jB?ub:99.; float z=min(zA,zB); if(s.hw>4.8||ctry){ float zeb=s.hw>5.4&&!ctry?1.:0.; 
   if(z>.2&&z<3.4&&zeb>.5&&s.len>24.){ mk=clamp((.27-abs(mod(s.v,1.1)-.55))/fw+.5,0.,1.)*min(1.,.54/fw)*step(av,s.hw-.4); if(fw>.6) mk=.45*step(av,s.hw-.4); mk*=edge(-(z-.2),fw)*edge(z-3.4,fw); }
   else if(z>3.4){ float rs=zA<zB?s.v:-s.v; if(z<5.2&&zeb>.5&&s.len>24.) mk=ln(z-4.5,.45,fw)*step(.2,rs)*step(av,s.hw-.4); else { float dash=step(fract(s.u/6.),.5);
     if(s.hw>9.){ float y=s.hw>16.5?ln(av-4.2,.12,fw):ln(av-.17,.12,fw); mk=y; mc=vec3(.6,.42,.06); for(float i=1.;i<s.lanes;i++){ float l=ln(av-i*lw,.14,fw)*dash; if(l>mk){ mk=l; mc=vec3(.62,.6,.55);} } float pl=ln(av-(s.hw-2.45),.1,fw); if(pl>mk){ mk=pl*.7; mc=vec3(.6); } }
     else if(!cob&&(s.hw>5.1||ctry)) { mk=ln(s.v,.14,fw)*dash; float pk=ln(av-(s.hw-2.3),.09,fw)*step(fract(s.u/6.),.08+.5*fw)*0.; float pt=ln(mod(s.u,6.)-3.,.1,fw)*step(s.hw-2.3,av)*(ctry?0.:1.); mk=max(mk,pt*.55); } } } }
  if(s.hw>9.&&s.hw<16.5&&!ctry){ float bl=fract(dot(s.dir,vec2(3.1,1.7)))>.35?1.:0.; if(bl>.5&&z>3.2){ float bd=abs(av-(s.hw-3.45))-.85; as=mix(as,vec3(.055,.17,.1)*(.75+.4*noise2(p*1.3)),edge(bd,fw)*(.55+.4*wear)); mk=max(mk,ln(bd,.12,fw)); mc=vec3(.6); } }
  if(s.hw>9.&&fw<.7){ float az=(zA<zB?zA:zB); float rs2=zA<zB?s.v:-s.v; if(az>8.&&az<13.&&rs2>.6&&av<s.lanes*lw){ float lx=mod(av,lw)-lw*.5; float y=az-8.; float sh=max(abs(lx)-.09,abs(y-2.9)-1.6); float hd=max(abs(lx)-(y-.1)*.33,max(y-1.5,.1-y)); float ar=min(sh,hd); float li=floor(av/lw); if(li>=s.lanes-1.) { vec2 q=vec2(lx-.45,y-2.6); ar=min(sh,max(abs(q.y)-(.55-q.x*.8),max(-q.x-.35,q.x-.55))); } mk=max(mk,edge(ar,fw)); mc=vec3(.62,.6,.55); } }
  as=mix(as,mc,mk*wear); float pud=smoothstep(.66,.74,noise2(p*.16+11.)*.62+noise2(p*.7)*.3+.16*smoothstep(-1.6,-.2,s.road)); float mh=hash21(floor(vec2(s.u/17.,s.v/3.))+s.dir*9.); if(mh>.72&&fw<.3){ vec2 q=(fract(vec2(s.u/17.,s.v/3.))-.5)*vec2(17.,3.); float r=length(q); as=mix(as,vec3(.05,.047,.045)*(1.+.8*step(.5,fract(q.x*5.))*step(.5,fract(q.y*5.))),edge(r-.36,fw)); as=mix(as,vec3(.02),ln(r-.38,.05,fw)); }
  if(s.hw>16.5&&ends>2.){ float md=max(av-3.8,2.-ends); vec4 g=lookCol(2,p,fw); g.rgb=mix(g.rgb,vec3(.36,.29,.2),edge(av-.9,fw)); g.rgb=mix(g.rgb,vec3(.42,.4,.37),edge(abs(md+.17)-.17,fw)); as=mix(as,g.rgb,edge(md,fw)); if(md<-.4) gCls=av<.9?8.:5.; }
  as*=1.-.5*pud; c=mix(c,vec4(as,mix(.74-.1*n,.07,pud*smoothstep(.5,.2,fw))),a); }
 return c; }
`;
