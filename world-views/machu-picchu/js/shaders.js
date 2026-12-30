// 空・山・石・草・霧の描き方。起動時に組み立てるので、どれも短くしておく
export const COMMON = `precision highp float; precision highp int; precision highp sampler2DArray;
#define PI 3.14159265
uniform vec3 uZen,uHor,uAnti,uSunC,uSunD; uniform float uTime,uAmb,uH,uVeil; uniform sampler2D uS0,uS1,uS2; uniform vec4 uG0,uG1,uG2; uniform vec4 uSea; uniform float uHaze,uCld;
float h1(vec2 p){ uvec2 q=uvec2(ivec2(floor(p+.5)))*uvec2(1597334673u,3812015801u); uint n=(q.x^q.y)*1597334673u; n^=n>>15; n*=2246822519u; return float(n>>8)/16777215.; }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
vec3 skyBase(vec3 d){ float y=max(d.y,0.); vec2 s=normalize(uSunD.xz+1e-5); float c=clamp(dot(normalize(d.xz+1e-5),s)*.5+.5,0.,1.); vec3 h=mix(uAnti,uHor,pow(c,1.7)); float t=1.-exp(-y*3.2); return mix(h,uZen,pow(t,.80)); }
vec3 air(vec3 c,vec3 w){ vec3 v=w-cameraPosition; float D=length(v); vec3 d=v/D; float f=1.-exp(-D*uHaze); vec3 a=mix(skyBase(normalize(vec3(d.x,.10,d.z))),uZen*1.25,.35)*.92+uSunC*.10*pow(max(dot(d,uSunD),0.),6.); return mix(c,a,f); }
// 流れる雲の影
float cloud(vec2 p){ if(uCld<=0.) return 1.; vec2 q=p*.0017+vec2(uTime*.006,-uTime*.003); return 1.-uCld*smoothstep(.50,.72,vn(q)*.62+vn(q*2.3+7.)*.28+vn(q*5.7)*.10); }
// 山の影: その場所に日が当たる時刻の画像
float lit(vec2 p){ vec2 u=(p-uG0.xy)/uG0.z; vec4 t; if(all(greaterThan(u,vec2(.004)))&&all(lessThan(u,vec2(.996)))) t=textureLod(uS0,u,0.); else { u=(p-uG1.xy)/uG1.z; if(all(greaterThan(u,vec2(.004)))&&all(lessThan(u,vec2(.996)))) t=textureLod(uS1,u,0.); else t=textureLod(uS2,(p-uG2.xy)/uG2.z,0.); } vec2 r=t.rg*14.+5.; return cloud(p)*uVeil*smoothstep(r.x-.04,r.x+.10,uH)*smoothstep(r.y+.04,r.y-.10,uH); }
vec3 skyL(vec3 n){ vec3 m=mix(uHor,uAnti,.5); return mix(m*.75+uZen*.4,uZen*.9+m*.45,n.y*.5+.5); }
vec3 safe(vec3 c){ return min(max(c,vec3(0.)),vec3(40.)); }`;
export const skyV = `out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;
export const skyF = `${COMMON} in vec3 vD; out vec4 o; float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.,9.); a*=.5; } return s; }
void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); float m=max(dot(d,uSunD),0.); c+=uSunC*(smoothstep(.99994,.99998,m)*6.+pow(m,700.)*.45+pow(m,40.)*.06)*step(-.02,d.y);
  if(d.y>.01){ vec2 p=d.xz/(d.y+.16)*1.25; vec2 w=vec2(uTime*.0022,3.); float n=fbm(p*vec2(.9,1.3)+w),e=fbm(p*vec2(.9,1.3)+w+uSunD.xz*.16),k=smoothstep(.47,.74,n)*smoothstep(.01,.16,d.y); float sh=clamp((n-e)*3.2+.55,0.,1.); vec3 cl=mix(skyBase(vec3(d.x,.08,d.z))*.80+uZen*.25,uSunC*.62+uHor*.75,sh*(.55+.45*pow(m*.5+.5,2.))); c=mix(c,cl,k*.86); } o=vec4(safe(c),1.); }`;
const SH = `uniform highp sampler2DShadow uSh; uniform mat4 uShM; uniform float uShT,uShO,uShB;
float shadow(vec3 w,vec3 n){ vec4 p=uShM*vec4(w+n*uShO,1.); vec3 q=p.xyz*.5+.5; vec2 e=abs(q.xy-.5)*2.; float k=max(e.x,e.y); if(k>1.||q.z>1.) return 1.; float s=0.; for(int i=0;i<8;i++){ float r=sqrt((float(i)+.5)/8.)*1.7,t=2.39996*float(i); s+=texture(uSh,vec3(q.xy+vec2(cos(t),sin(t))*r*uShT,q.z-uShB)); } return mix(s/8.,1.,smoothstep(.88,1.,k)); }`;
export const townV = `in vec3 aP; in vec2 aC; in vec4 aN; in vec2 aU; uniform vec3 uO; out vec3 vW,vN; out vec2 vU,vC; flat out int vM; void main(){ vW=aP*.002+uO; vN=aN.xyz/127.; vM=int(aN.w+.5); if(vM<0) vM+=256; vU=aU; vC=aC; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const townF = `${COMMON}${SH}
#ifdef STONE
in vec4 vS;
#endif
uniform sampler2DArray uT; uniform sampler2D uSp; uniform vec4 uSpR; uniform float uWet,uNear; in vec3 vW,vN; in vec2 vU,vC; flat in int vM; out vec4 o;
vec4 tx(vec2 u,float l){ vec4 t=texture(uT,vec3(u,l)); return vec4(t.rgb*t.rgb,t.a); }
void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vW); if(!gl_FrontFacing&&(vM==10||vM<=2)) n=-n; float D=distance(cameraPosition,vW); vec4 t; float H=.05; vec2 u=vU; bool gr=vM>=6&&vM<=8; vec3 b;
  if(gr){ vec2 w=vW.xz+(vM==7?vec2(.71,-.63)*vW.y:vec2(0.)); vec3 s=texture(uSp,(w-uSpR.xy)/uSpR.zw).rgb; float nz=vn(w*.35)*.6+vn(w*1.3)*.4; vec4 a=tx(w/2.6,6.)*vec4(1.10,1.0,1.05,1.),dr=tx(w/2.9+.3,7.),e=tx(w/4.,8.),f=tx(w/3.,9.); float far=smoothstep(10.,60.,D); float fw=.62+.38*vn(w*.55)+.42*(vn(w*vec2(.17,.13)+3.)-.5)+.30*(vn(w*2.3)-.5); a.rgb=mix(a.rgb,vec3(.118,.142,.034)*fw,far*.75); dr.rgb=mix(dr.rgb,vec3(.235,.185,.075)*fw,far*.75); float k=smoothstep(.25,.75,s.g*1.2+(nz-.5)*.9); t=mix(a,dr,k); t.rgb*=.66+.62*vn(w*.11)*(.75+.5*vn(w*.9)); t.rgb=mix(t.rgb,t.rgb*vec3(1.25,.98,.62),smoothstep(.45,.8,vn(w*.045+9.))*.6); float di=vM==7?0.:s.r; if(vM==8) di=1.; float q=smoothstep(.36,.62,di+(nz-.5)*.7+(e.a-t.a)*.35); t=mix(t,e,q); float fl=vM==7?0.:smoothstep(.45,.7,s.b+(f.a-.5)*.5); t=mix(t,f,fl); if(n.y<.80&&vM!=7){ vec2 z=abs(n.x)>abs(n.z)?vW.zy:vW.xy; vec4 rk=tx(z/7.,5.); rk.rgb*=.75; t=mix(t,rk,smoothstep(.78,.62,n.y+(nz-.5)*.2)); } b=t.rgb; H=.030; t.rgb*=mix(1.,.62,q); b=t.rgb; u=w/2.6; }
  else {
#ifdef STONE
  t=vec4(textureLod(uT,vec3(vS.xy,float(vM)),4.).rgb,.6); t.rgb*=t.rgb; vec4 g0=tx(vS.zw/1.35+vS.xy*7.,12.); t.rgb=mix(t.rgb,vec3(dot(t.rgb,vec3(.35,.45,.2)))*vec3(1.03,1.,.95),.45); t.rgb*=mix(vec3(1.),g0.rgb*3.1,.85)*1.04; t.a=g0.a;
#else
  t=tx(u,float(vM));
#endif
  b=t.rgb; if(vM==4){ H=.016; b*=mix(vec3(.46,.45,.44),vec3(.84,.80,.73),vC.x); } else if(vM>=12){ H=.010; float al=abs(n.x)>abs(n.z)?vW.z:vW.x; float st=vn(vec2(al*2.3,vW.y*.32+al*.2))*.6+vn(vec2(al*7.,vW.y*.7))*.4; b*=mix(.46,.76,vC.x)*vec3(1.03,1.,.94)*(1.-.42*smoothstep(.50,.82,st)*(1.-abs(n.y))); b*=.86+.26*vn(vW.xz*.9+vW.y*1.3); if(vM==12) b=mix(b,b*vec3(1.02,.96,1.0),smoothstep(.45,.8,vn(vW.xz*.6+vW.y*.8+20.))*.6); } else if(vM==10){ H=.05; b*=.55+.6*vn(vW.xz*1.7); } else { H=vM==0?.07:vM==1?.05:.035; float nr=smoothstep(22.,5.,D);
#ifdef STONE
  nr=0.; H=.014;
#endif
  if(nr>0.){ vec4 g=tx(u*3.1,12.); b*=mix(vec3(1.),g.rgb*3.0,nr*.75); t.a+=(g.a-.62)*.10*nr; } b*=(.50+.40*vn(vW.xz*.23+vW.y*.31))*vec3(.93,.95,.96); } b*=.86+.28*vn(vec2(vW.x+vW.z,vW.y*.35)*.9);
#ifndef STONE
  if(vM<=2) b*=mix(.40,1.,smoothstep(uNear*.72,uNear,D+.01));
#endif
 }
  float bf=smoothstep(60.,8.,D); if(bf>0.){ vec3 px=dFdx(vW),py=dFdy(vW); float hx=dFdx(t.a),hy=dFdy(t.a); if(!gr){ vec2 ux=dFdx(u),uy=dFdy(u); 
#ifdef STONE
 vec2 sx=dFdx(vS.zw)/1.35,sy=dFdy(vS.zw)/1.35,s0=vS.zw/1.35+vS.xy*7.; hx=(texture(uT,vec3(s0+sx*.7,12.)).a-t.a)/.7; hy=(texture(uT,vec3(s0+sy*.7,12.)).a-t.a)/.7;
#else
 hx=texture(uT,vec3(u+ux*.7,float(vM))).a-t.a; hy=texture(uT,vec3(u+uy*.7,float(vM))).a-t.a; hx/=.7; hy/=.7;
#endif
 } vec3 r1=cross(py,n),r2=cross(n,px); float dt=dot(px,r1); vec3 g=sign(dt)*(hx*r1+hy*r2)*H*bf; n=normalize(abs(dt)*n-g+n*1e-9); }
  float ao=vC.y*vC.y; ao=min(1.,pow(ao,.75)*1.15+.07); if(gr) ao=max(ao,.40); float nl=max(dot(n,uSunD),0.); float s=0.; if(uSunC.r>.001){ s=lit(vW.xz); if(s>0.&&nl>0.) s*=shadow(vW,normalize(vN)); }
  vec3 sk=skyL(n); sk=mix(sk,vec3(dot(sk,vec3(.3,.5,.2))),.30); vec3 L=uSunC*nl*s+sk*uAmb*2.0*ao+uSunC*vec3(.20,.17,.11)*max(uSunD.y+.10,0.)*ao*(1.15-.5*n.y);
  if(gr) L+=uSunC*s*.18*pow(max(dot(-v,uSunD),0.),3.)*vec3(.9,1.,.3);
  vec3 c=b*L; float F=.03+.35*pow(1.-max(dot(n,v),0.),5.); c+=skyBase(reflect(-v,n)*vec3(1,1,1))*F*ao*(.10+uWet*.55)*smoothstep(-.2,.4,reflect(-v,n).y); o=vec4(safe(air(c,vW)),1.); }`;
// 立体の石。形の表(uLib)から輪郭を引き、壁の面の上でふくらませる。遠くでは平らに戻して壁の画像へつなぐ
export const stoneV = `in float aI; in vec3 iP; in float iD; in vec4 iL; in vec3 iNn,iTn; in float iA,iK; uniform vec3 uO; uniform highp sampler2D uLib; uniform float uRad; out vec3 vW,vN; out vec2 vU,vC; out vec4 vS; flat out int vM; void main(){ vec4 iN=vec4(iNn,iA),iT=vec4(iTn,iK); int id=int(iD+.5),v=int(aI+.5),r=v/14,k=v-r*14; vec4 h=texelFetch(uLib,ivec2(0,id),0); vec2 p=r==3?vec2(0.):texelFetch(uLib,ivec2(k+1,id),0).xy; vec3 n=normalize(iN.xyz),t=normalize(iT.xyz),b=cross(n,t); vec3 o=iP*.002+uO; float D=distance(cameraPosition,o),s=smoothstep(uRad,uRad*.72,D); float q=fract(iD*.6180339+dot(iP,vec3(.0131,.0077,.0193))),q2=fract(q*17.31);
  float a=k<14?1.:0.; vec2 dr=normalize(p+1e-5); float sc=r==0?1.02:r==2?.70:0.; float bev=min(.013,h.w*.085); vec2 c=r==1?p-dr*bev:r==2?p-dr*min(bev*3.4,h.w*.42):p*sc; c=clamp(c,iL.xy*.508,iL.zw*.508); float B=min(.034,h.w*.13+.010)*iT.w*2.55*(.55+.9*q); vec2 tl=(vec2(q,q2)-.5)*.22; float z=(r==0?-.018:r==1?B*.66:B)+(r>0?dot(c,tl):0.); vec3 nn=r==0?normalize(vec3(dr*1.,.35)):r==1?normalize(vec3(dr*.62-tl,1.)):normalize(vec3(dr*(r==2?.05:0.)-tl,1.));
  vW=o+t*c.x+b*c.y+n*(z*s-.004*(1.-s)); vN=normalize(t*nn.x+b*nn.y+n*nn.z); vM=int(h.z+.5); vU=vec2(0.); vC=vec2(.5,iN.w*(r==0?.50:r==1?.93:1.)); vS=vec4(h.xy,c+(a>0.?dr*(B+.018-z)*1.15:vec2(0.))+vec2(q,q2)*3.); gl_Position=s<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vW,1.); }`;
// 草の縁に植える房
export const tuftV = `in vec3 iP; in vec2 iY; uniform vec3 uO; uniform float uTime,uRad; out vec3 vW; out float vT,vC,vD; float h(float n){ return fract(sin(n)*43758.5453); } void main(){ vec3 o=iP*.002+uO; float D=distance(cameraPosition,o),s=smoothstep(uRad,uRad*.6,D),e=h(dot(iP,vec3(.013,.071,.037))),f=h(e*91.+position.z); float y=iY.x*6.2831853+(f-.5)*2.4,t=position.y,L=(.13+.16*f*e+.07*e)*s; vec2 q=vec2(cos(y),-sin(y)); vec3 w=o+vec3((h(e+position.z*3.)-.5)*.12,0.,(h(e*3.+position.z)-.5)*.12); w.xz+=q*L*(t*.35+t*t*(.45+.4*f)); w.y+=L*(t*(.95-.5*f)-t*t*(.55+.55*f)); w.xz+=vec2(-q.y,q.x)*position.x*.0042*(1.+D*.16); w.xz+=q*t*t*.02*sin(uTime*1.6+o.x*.9+o.z*.6); vW=w; vT=.25+.75*t; vC=f*.7; vD=.02+.30*e; gl_Position=s<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const landV = `in vec2 aG; uniform highp usampler2D uHT; uniform vec4 uL; uniform vec2 uLH; uniform int uN; out vec3 vW; void main(){ ivec2 i=ivec2(aG); float h=float(texelFetch(uHT,min(i,ivec2(uN-1)),0).r)/65535.; vW=vec3(uL.x+aG.x*uL.z,mix(uLH.x,uLH.y,h),uL.y+aG.y*uL.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const landF = `${COMMON} uniform sampler2DArray uT; uniform sampler2D uNT,uST,uRv; uniform vec4 uGT; uniform float uCut,uLv,uFo; in vec3 vW; out vec4 o;
vec4 tx(vec2 u,float l){ vec4 t=texture(uT,vec3(u,l)); return vec4(t.rgb*t.rgb,t.a); }
void main(){ vec2 w=vW.xz,u=(w-uGT.xy)/uGT.z; vec3 q=texture(uNT,u).rgb; vec3 n; n.xz=q.rg*2.-1.; n.y=sqrt(max(.02,1.-dot(n.xz,n.xz))); n=normalize(n); vec3 st=texture(uST,u).rgb; vec3 v=normalize(cameraPosition-vW); float D=distance(cameraPosition,vW),ao=q.b;
  float big=vn(w*.021)*.6+vn(w*.006)*.4; vec3 a=abs(n); vec2 ru=a.x>a.z?vW.zy:vW.xy; vec3 tw=pow(a,vec3(4.)); tw/=tw.x+tw.y+tw.z; vec4 cn=tx(w/48.,11.)*tw.y+tx(vW.zy/44.,11.)*tw.x+tx(vW.xy/44.+.3,11.)*tw.z,c2=tx(w.yx/170.+.37,11.); cn=mix(cn,c2,smoothstep(700.,3500.,D)*.8); vec3 veg=cn.rgb*mix(vec3(.66,.66,.50),vec3(1.30,1.02,.62),big); veg*=mix(.55,1.,smoothstep(uFo*.55,uFo,D)); float cav=smoothstep(.25,.95,ao); veg*=mix(vec3(.34,.42,.46),vec3(1.06,1.03,.98),cav); veg*=.72+.56*(vn(w*.055)*.5+vn(w*.19)*.5); 
  vec4 r=tx(ru*vec2(1.,.45)/26.,5.),r2=tx(ru*vec2(1.,.30)/120.+.4,5.); vec3 rk=mix(r.rgb,r2.rgb,.55)*mix(vec3(.52,.52,.53),vec3(1.02,.95,.85),vn(ru*vec2(.05,.010)+7.)); rk*=.62+.65*vn(ru*vec2(.30,.022)); rk*=mix(.55,1.05,cav); rk=mix(rk,vec3(.25,.165,.10)*(.6+.8*r.a),smoothstep(.62,.85,vn(ru*vec2(.022,.012)+31.))*.40);
  float k=smoothstep(.30,.62,st.b+(r.a-cn.a)*.35+(vn(w*.12)-.5)*.5+(vn(ru*vec2(.05,.016)+3.)-.5)*.30); vec3 b=mix(veg,rk,k); float gs=smoothstep(.35,.75,vn(w*.013+40.))*smoothstep(-160.,60.,vW.y)*(1.-k); b=mix(b,vec3(.17,.175,.055)*(.7+.6*cn.a),gs*.45);
  float hh=mix(cn.a*2.6,(r.a+r2.a*1.5)*1.3,k); vec3 px=dFdx(vW),py=dFdy(vW); float hx=dFdx(hh),hy=dFdy(hh); vec3 r1=cross(py,n),r3=cross(n,px); float dt=dot(px,r1); vec3 g=sign(dt)*(hx*r1+hy*r3)*smoothstep(3500.,200.,D); vec3 nb=normalize(abs(dt)*n-clamp(g,-abs(dt)*1.2,abs(dt)*1.2)+n*1e-7);
  ao=min(1.,ao*1.05)*mix(.45+.60*cn.a,.7+.35*r.a,k); vec2 e=st.rg*14.+5.; float s=cloud(w)*uVeil*smoothstep(e.x-.04,e.x+.10,uH)*smoothstep(e.y+.04,e.y-.10,uH); float nl=max(dot(nb,uSunD),0.)*smoothstep(-.05,.25,dot(n,uSunD)+.08);
  float rv=texture(uRv,(w-uG1.xy)/uG1.z).r; float wt=smoothstep(.62,.72,rv); vec3 sk=skyL(nb); vec3 L=uSunC*nl*s+sk*uAmb*2.0*ao+uSunC*vec3(.13,.13,.08)*max(uSunD.y,0.)*ao; vec3 c=b*L; if(wt>0.){ float f=vn(w*vec2(.05,.05)+uTime*.25)*.6+vn(w*.21-uTime*.6)*.4; vec3 wc=mix(vec3(.10,.115,.085),vec3(.55,.56,.50),smoothstep(.55,.80,f)); c=mix(c,wc*(uSunC*s*.6+sk*uAmb*1.8)+skyBase(vec3(0,1,0))*.06,wt); }
  o=vec4(safe(air(c,vW)),1.); }`;
export const depthV = `in vec3 aP; uniform vec3 uO; uniform mat4 uShM; void main(){ gl_Position=uShM*vec4(aP*.002+uO,1.); }`;
export const depthF = `precision highp float; out vec4 o; void main(){ o=vec4(1.); }`;
// 木・やぶ・リャマ。aC.a: 2以上=葉
// リャマの動き。骨は首の根元・頭・左右の耳。時間と場所(1頭ごとに違う)だけから決まるので、影も同じ形になる
const LM = `
#ifdef LM
in vec4 aW; uniform float uBn[10]; uniform vec3 uEye;
vec3 rot(vec3 p,vec3 a,float t){ float c=cos(t); return p*c+cross(a,p)*sin(t)+a*dot(a,p)*(1.-c); }
float rnd(float n){ return fract(sin(n*12.9898+iP.x*3.17+iP.z*1.73)*43758.547); }
float hold(float t,float T,float m,float k){ float i=floor(t/T); return mix(rnd(i-1.+k),rnd(i+k),smoothstep(0.,m,fract(t/T))); }
void move(inout vec3 p,inout vec3 n){ float t=uTime+rnd(3.)*40.; bool gz=uBn[9]==1.; vec3 nb=vec3(uBn[0],uBn[1],0.),hc=vec3(uBn[2],uBn[3],0.),u=vec3(uBn[4],uBn[5],0.),v=vec3(-u.y,u.x,0.),Y=vec3(0.,1.,0.),Z=vec3(0.,0.,1.);
 // 近くに人(カメラ)が来たら、そちらを見る。まうしろは見ない
 vec3 e=uEye-iP.xyz; float c=cos(iR),s=sin(iR); e=vec3(e.x*c+e.z*s,e.y,e.z*c-e.x*s)/iP.w-hc; float ya=atan(-e.z,e.x),see=smoothstep(9.,4.5,length(e.xz))*smoothstep(2.5,1.7,abs(ya));
 float f=fract(t/19.),up=gz?max(smoothstep(.52,.62,f)*smoothstep(.96,.86,f),0.):0.;
 float yaw=(hold(t,5.5,.24,0.)-.5)*(gz?mix(.45,1.1,up):1.7),nod=(hold(t,7.3,.2,50.)-.5)*.22,pit=gz?up*1.34+(1.-up)*.030*sin(t*1.9):nod*.4;
 if(!gz){ yaw=mix(yaw,clamp(ya,-1.35,1.35),see); nod=mix(nod,clamp(atan(e.y,length(e.xz))+.10,-.45,.35),see); } else nod=-up*.30+(1.-up)*.07*sin(t*3.8);
 // かむ: 下あごを横へずらしながら回す
 float eat=gz?1.:smoothstep(.40,.60,hold(t,8.,.1,90.)); vec3 q=p-hc; float jaw=aW.y*smoothstep(-.040,-.062,dot(q,v))*smoothstep(.03,.12,dot(q,u))*eat; p+=jaw*(Z*.0075*sin(t*6.5)+v*.0022*(cos(t*6.5)-1.));
 // 耳: ときどきぴくっと、ふだんはゆっくり向きを変える
 if(aW.z>.2){ float sd=aW.z>.7?1.:-1.,T=t*.55+sd*.31,k=fract(T),h=rnd(floor(T)+sd*7.+200.); float tw=h>.52?sin(k*25.)*exp(-k*6.)*.42:0.; float sw=(hold(t+sd*1.3,3.7,.12,120.+sd*9.)-.5)*.9*(1.-see*.8); vec3 b=vec3(uBn[6],uBn[7],uBn[8]*sd); p=b+rot(rot(p-b,v,sw+tw*.6),u,sd*(tw+.10*abs(sw))); n=rot(rot(n,v,sw+tw*.6),u,sd*(tw+.10*abs(sw))); }
 // 頭 → 首(根元から先へ少しずつ)
 float hy=yaw*.45*aW.y,hp=nod*aW.y; p=hc+rot(rot(p-hc,Z,hp),Y,hy); n=rot(rot(n,Z,hp),Y,hy);
 float ny=yaw*.55*aW.x,np=pit*aW.x; p=nb+rot(rot(p-nb,Z,np),Y,ny); n=rot(rot(n,Z,np),Y,ny);
 // しっぽと呼吸
 float tl=aW.w*(.16*sin(t*1.3)+.45*sin(t*7.)*smoothstep(.72,.80,hold(t,6.1,.05,160.))); vec3 tb=vec3(-.62,0.,0.); p=tb+rot(p-tb,Y,tl)*vec3(1.); n=rot(n,Y,tl);
 float br=(1.-aW.x)*smoothstep(.55,.2,abs(p.x+.05))*smoothstep(.30,.55,p.y+(uBn[9]==2.?.5:0.)); p+=n*br*.007*sin(t*1.7); }
#endif
`;
export const propV = `in vec4 aC,iP; in vec3 iC; in float iR; uniform float uTime; out vec3 vW,vN,vA; out float vK; ${LM} void main(){ float c=cos(iR),s=sin(iR); vec3 p=position,n=normal;
#ifdef LM
 move(p,n);
#endif
 p*=iP.w; p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c); n=vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c); bool lf=aC.a>=2.; if(lf) p+=vec3(sin(uTime*1.1+iP.x+p.y*2.),0.,cos(uTime*.9+iP.z+p.x*2.))*.022*p.y; vW=p+iP.xyz; vN=n; vA=aC.rgb*(lf?iC:vec3(1.)); vK=aC.a; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
export const propF = `${COMMON}${SH}
 in vec3 vW,vN,vA; in float vK; out vec4 o; void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vW); bool lf=vK>=2.; 
#ifndef FUR
 if(!gl_FrontFacing&&!lf) n=-n;
#endif
 float ao=lf?vK-2.:vK; float s=lit(vW.xz)*shadow(vW,n); float nl=max(dot(n,uSunD),0.); if(lf) nl=nl*.65+.22+.35*pow(max(dot(-v,uSunD),0.),2.); vec3 b=vA*(.8+.4*vn(vW.xy*9.+vW.z*7.));
#ifdef FUR
 { float w=dot(n,uSunD); nl=max((w+.25)/1.25,0.); b=vA*(.88+.24*vn(vW.xy*31.+vW.z*27.)); float bk=pow(1.-abs(dot(n,v)),3.)*pow(max(dot(-v,uSunD),0.),3.); nl+=bk*1.6; if(vK>1.2){ ao=1.; nl+=30.*pow(max(dot(n,normalize(v+uSunD)),0.),180.); b+=skyL(reflect(-v,n))*.02; } }
#endif
#ifdef FAR
 { vec3 q=vW*2.6; float e=dot(n,v),k1=vn(q.xy+q.z*.8),k2=vn(q.zy*1.9+q.x*1.1),k3=vn(q.xz*1.7-q.y); if(e<.62*(k1*.6+k2*.4)+.02) discard; n=normalize(n+(vec3(k1,k3,k2)-.5)*1.5); ao*=.45+1.0*(k2*.5+k3*.5); b*=.75+.55*k3; nl=max(dot(n,uSunD),0.)*.65+.22+.35*pow(max(dot(-v,uSunD),0.),2.); }
#endif
#ifdef FOREST
 float DD=distance(cameraPosition,vW); vec3 z=vW*1.9; float f=vn(z.xy+z.z*.7)*.55+vn(z.zy*2.3+z.x)*.45; float ff=mix(1.,.45+1.15*f,smoothstep(25.,120.,DD)*smoothstep(1500.,400.,DD)); b*=ff; ao*=mix(1.,ff,.5);
#endif
 vec3 c=b*(uSunC*nl*s*mix(1.,ao,.6)+skyL(n)*uAmb*2.*ao+uSunC*vec3(.14,.13,.07)*max(uSunD.y,0.)*ao); o=vec4(safe(air(c,vW)),1.); }`;
// 山の森。遠い端では小さくして地面の画像へつなぐ
export const forV = propV.replace('uniform float uTime;', 'uniform float uTime,uFo;').replace('position*iP.w', 'position*iP.w*smoothstep(uFo,uFo*.72,distance(cameraPosition,iP.xyz))').replace('*.022*p.y', '*.010*p.y');
export const propDV = `in vec4 iP; in float iR; uniform mat4 uShM; uniform float uTime; ${LM} void main(){ float c=cos(iR),s=sin(iR); vec3 p=position,n=normal;
#ifdef LM
 move(p,n);
#endif
 p*=iP.w; p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c); gl_Position=uShM*vec4(p+iP.xyz,1.); }`;
// 足もとの草。カメラのまわりだけに生やす
export const grassV = `in vec4 iA; uniform sampler2D uWk,uSp; uniform vec4 uWkR,uSpR; uniform float uTime,uRad; out vec3 vW; out float vT,vC,vD; void main(){ vec2 cam=cameraPosition.xz; vec2 p=mod(iA.xy*uRad*2.-cam,uRad*2.)-uRad+cam; vec2 u=(p-uWkR.xy)/uWkR.zw; float e=.7/uWkR.z,h=texture(uWk,u).r,a=texture(uWk,u+vec2(e,0)).r,b=texture(uWk,u-vec2(e,0)).r,c=texture(uWk,u+vec2(0,e)).r,d=texture(uWk,u-vec2(0,e)).r; float dv=max(max(abs(a-h),abs(b-h)),max(abs(c-h),abs(d-h))); vec3 s=texture(uSp,(p-uSpR.xy)/uSpR.zw).rgb; float r=length(p-cam); float k=step(dv,.45)*(1.-smoothstep(.12,.40,s.r+s.b))*smoothstep(uRad,uRad*.6,r); if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) k=0.; float H=(.035+.075*iA.z*iA.z)*k*(.7+s.g*1.5); float t=position.y; vec2 q=vec2(cos(iA.w),sin(iA.w)); vec3 w=vec3(p.x,h-.01,p.y); w.xz+=q*position.x*.0055*(1.+r*.10); w.y+=t*H; w.xz+=vec2(-q.y,q.x)*t*t*H*(.55+.25*sin(uTime*1.7+p.x*.8+p.y*.5)); vW=w; vT=t; vC=iA.z; vD=s.g; gl_Position=k<.02?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const grassF = `${COMMON}${SH} in vec3 vW; in float vT,vC,vD; out vec4 o; void main(){ vec3 v=normalize(cameraPosition-vW); vec3 b=mix(mix(vec3(.095,.120,.018),vec3(.215,.215,.045),vC),vec3(.33,.28,.11),smoothstep(.2,.9,vD*1.3+vC*.25-.1)); b*=.35+.85*vT; float s=lit(vW.xz)*shadow(vW,vec3(0,1,0)); vec3 L=uSunC*s*(max(uSunD.y,0.)*.75+.10+.55*vT*pow(max(dot(-v,uSunD),0.),2.))+skyL(vec3(0,1,0))*uAmb*1.7*(.4+.6*vT); o=vec4(safe(air(b*L,vW)),1.); }`;
export const fsV = `out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
// 霧: 目の方向に沿って濃さを足し合わせる(画面の1/4の細かさ)。rgb=霧の明るさ a=向こうの透け具合
export const fogF = `${COMMON} precision highp sampler3D; uniform highp sampler2D uD; uniform sampler3D uN3; uniform mat4 uInv; uniform vec3 uCam; uniform vec4 uMist; uniform vec2 uNF; uniform float uFar; in vec2 vU; out vec4 o;
float dens(vec3 p,float t){ vec3 w=vec3(uTime*4.2,uTime*.35,uTime*1.6); vec3 g=vec3(p.x*.80+p.z*.60,p.y,p.z*.80-p.x*.60); float a=textureLod(uN3,(g*vec3(.55,2.1,1.)+w)/900.,0.).r; vec3 q=g+vec3(0.,(a-.5)*90.,(a-.5)*260.); float b=t<2600.?mix(textureLod(uN3,(q*vec3(.34,2.6,1.05)+w*1.6)/230.,0.).r,.5,smoothstep(1500.,2600.,t)):.5; float c=t<420.?mix(textureLod(uN3,(q*vec3(.45,2.4,1.)+w*2.2)/64.,0.).r,.5,smoothstep(220.,420.,t)):.5; float n=a*.66+b*.26+c*.08;
  float top=uSea.x+(a-.5)*uSea.z*.9+(b-.5)*uSea.z*.30; float s=uSea.y*pow(smoothstep(top+uSea.w*.5,top-uSea.w*1.3,p.y),1.6)*(.72+.56*b);
  float m=uMist.x*smoothstep(uMist.y-.05,uMist.y+.22,n)*smoothstep(uMist.z+uMist.w,uMist.z,p.y); return s+m; }
void main(){ float z=textureLod(uD,vU,0.).r; vec4 h=uInv*vec4(vU*2.-1.,z*2.-1.,1.); vec3 P=h.xyz/h.w,d=P-uCam; float L=length(d); d/=L; if(z>=1.) L=1e5; L=min(L,uFar); if(uSea.y+uMist.x<1e-6){ o=vec4(0.,0.,0.,1.); return; }
  ivec2 I=ivec2(gl_FragCoord.xy)&3; int bx=I.x^I.y; float j=(float(((bx&1)<<3)|((I.y&1)<<2)|(bx&2)|((I.y&2)>>1))+.5)/16.; float T=1.; vec3 S=vec3(0.); float cs=max(dot(d,uSunD),0.); float ph=.55+1.2*pow(cs,8.)+.5*cs; vec3 am=(uZen*.55+mix(uHor,uAnti,.5)*.75)*uAmb*1.55; vec3 sun=uSunC*.62; const float N=34.; float K=log(uFar/3.+1.)/N,t0=0.;
  for(float i=0.;i<N;i++){ float t1=3.*(exp((i+1.)*K)-1.); float t=mix(t0,t1,j); if(t0>L||T<.01) break; float dt=min(t1,L)-t0; t=min(t,L); vec3 p=uCam+d*t; float e=dens(p,t); if(e>1e-6){ float dep=max(uSea.x-p.y,0.); float g=exp(-dep*.012)*(1.-.35*smoothstep(.0,.02,e)); float q=exp(-e*dt); vec3 li=sun*ph*g*smoothstep(-.02,.10,uSunD.y)+am*(.55+.45*g); S+=T*(1.-q)*li; T*=q; } t0=t1; }
  o=vec4(min(S,vec3(20.)),T); }`;
export const fogB = `precision highp float; uniform sampler2D uF; uniform highp sampler2D uD; uniform vec2 uR,uNF; in vec2 vU; out vec4 o; float lz(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
void main(){ vec2 i=floor(gl_FragCoord.xy); float z=lz(textureLod(uD,(i+.5)/uR,0.).r); vec4 s=vec4(0.); float w=0.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec2 q=(i+vec2(x,y)+.5)/uR; float dz=abs(lz(textureLod(uD,q,0.).r)-z)/(z+1.); float k=(abs(x)==2?.5:1.)*(abs(y)==2?.5:1.)/(1.+dz*dz*900.); s+=textureLod(uF,q,0.)*k; w+=k; } o=s/w; }`;
export const mixF = `precision highp float; uniform sampler2D uC,uF; uniform highp sampler2D uD; uniform vec2 uR,uNF; in vec2 vU; out vec4 o; float lz(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
void main(){ vec3 c=textureLod(uC,vU,0.).rgb; float z=lz(textureLod(uD,vU,0.).r); vec2 p=vU*uR-.5,i=floor(p),f=p-i; vec4 s=vec4(0.); float w=0.; for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){ vec2 q=(i+vec2(x,y)+.5)/uR; float dz=abs(lz(textureLod(uD,q,0.).r)-z)/(z+1.); vec2 e=abs(vec2(x,y)-f); float k=max(0.,2.-e.x)*max(0.,2.-e.y)/(1e-3+dz*dz*40.+.02); s+=textureLod(uF,q,0.)*k; w+=k; } s/=w; o=vec4(c*s.a+s.rgb,1.); }`;
