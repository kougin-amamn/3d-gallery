// 空・もや・光の共通計算と、各素材のシェーダー。
// 地形と岩の光は Blender(Cycles)で焼き込んだ値を読み、太陽の高さに合わせて混ぜる。
export const COMMON = /* glsl */`
uniform vec3 uZen,uMid,uHor,uGlow,uAmb,uSunC,uSunD; uniform vec4 uSunW; uniform float uHaze,uMist,uTime,uGlowK; uniform sampler2D uDet;
vec4 safe(vec3 c){ // NaN と極端な値を止める(光のにじみで画面全体に広がるため)
  if(!(c.r<1e4&&c.g<1e4&&c.b<1e4)) c=uHor; return vec4(clamp(c,0.,40.),1.); }
vec3 skyCol(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(uHor,uMid,smoothstep(0.,.24,y)); c=mix(c,uZen,smoothstep(.12,.9,y));
  vec2 h=normalize(d.xz+1e-5), sh=normalize(uSunD.xz); float az=dot(h,sh)*.5+.5;
  c=mix(c,uGlow,pow(az,7.)*exp(-y*5.5)*.85*uGlowK);
  float s=max(dot(d,normalize(uSunD+vec3(0,.015,0))),0.);
  c+=uGlow*(pow(s,10.)*.16+pow(s,70.)*.42)*uGlowK;
  return c;
}
float layer(float y0,float y1,float dist,float H){ // 指数的に薄くなる層を視線に沿って積分
  float dy=y1-y0; float a=exp(-max(y0,-40.)/H),b=exp(-max(y1,-40.)/H);
  return abs(dy)<.5? a*dist : H*(a-b)/dy*dist;
}
vec3 fog(vec3 col,vec3 wp){
  vec3 v=wp-cameraPosition; float dist=length(v); vec3 d=v/dist;
  float n=texture2D(uDet,wp.xz*.00042+uTime*.00035).b*.7+texture2D(uDet,wp.xz*.0013-uTime*.0005).b*.3;
  float tau=8.5e-5*uHaze*layer(cameraPosition.y,wp.y,dist,900.);
  tau+=.0026*uMist*smoothstep(.36,.68,n)*layer(cameraPosition.y-8.,wp.y-8.,min(dist,5000.),24.);
  float f=1.-exp(-tau);
  float s=max(dot(d,uSunD),0.);
  vec3 fc=skyCol(normalize(vec3(d.x,max(d.y,0.)*.4+.012,d.z)))*mix(.80,1.05,s);
  return mix(col,fc,f);
}
`;
const faceN = `vec3 faceN(vec3 p){ vec3 n=cross(dFdx(p),dFdy(p)); float l=length(n); return l>0.?n/l:vec3(0.,1.,0.); }`;
const varW = `varying vec3 vW;`;
export const terrainV = `${varW} varying vec2 vT; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vT=vec2(w.x,-w.z)/2800.+.5; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const terrainF = COMMON + faceN + `${varW} varying vec2 vT; uniform sampler2D uAlb,uL1,uL2;
void main(){
  vec3 n=faceN(vW); float dist=distance(vW,cameraPosition);
  vec3 a=texture2D(uAlb,vT).rgb;
  float k1=1.-smoothstep(80.,1100.,dist), k2=1.-smoothstep(15.,220.,dist);
  vec3 w=abs(n); w=pow(w,vec3(2.)); w/=(w.x+w.y+w.z);
  vec3 X=dFdx(vW),Y=dFdy(vW); float st=0.,fi=0.; vec2 s1=vec2(.034,.010);
  if(k1>0.) st=textureGrad(uDet,vW.zy*s1,X.zy*s1,Y.zy*s1).g*w.x+textureGrad(uDet,vW.xy*s1,X.xy*s1,Y.xy*s1).g*w.z+textureGrad(uDet,vW.xz*.034,X.xz*.034,Y.xz*.034).r*w.y-.5;
  if(k2>0.) fi=textureGrad(uDet,vW.zy*.21,X.zy*.21,Y.zy*.21).r*w.x+textureGrad(uDet,vW.xz*.21,X.xz*.21,Y.xz*.21).r*w.y+textureGrad(uDet,vW.xy*.21,X.xy*.21,Y.xy*.21).r*w.z-.5;
  a*=clamp(1.+st*.62*k1+fi*1.0*k2,.35,1.6);
  vec3 l1=texture2D(uL1,vT).rgb; l1*=l1; vec3 l2=texture2D(uL2,vT).rgb; l2*=l2;
  float sun=dot(vec4(l1,l2.r),uSunW);
  sun*=clamp(1.+(st*.7*k1+fi*1.3*k2),.2,1.8);
  float up=smoothstep(-.1,.9,n.y);
  vec3 c=a*(uAmb*l2.b*(1.+.0*up)+uSunC*(sun+l2.g*.75*uSunW.w+l2.g*.6*(uSunW.y+uSunW.z)));
  gl_FragColor=safe(fog(c,vW));
}`;
export const rockV = `attribute vec4 color,_l1,_l2; ${varW} varying vec4 vC,vL1; varying vec2 vL2;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=color; vL1=_l1*_l1; vL2=_l2.xy*_l2.xy; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const rockF = COMMON + faceN + `${varW} varying vec4 vC,vL1; varying vec2 vL2; uniform float uLamp;
void main(){
  vec3 n=faceN(vW); float dist=distance(vW,cameraPosition);
  vec3 a=pow(vC.rgb,vec3(2.2)); float k1=1.-smoothstep(60.,700.,dist),k2=1.-smoothstep(12.,160.,dist);
  vec3 w=abs(n)+1e-4; w/=(w.x+w.y+w.z);
  vec3 X=dFdx(vW),Y=dFdy(vW); float st=0.,fi=0.; vec2 s1=vec2(.055,.012);
  if(k1>0.) st=textureGrad(uDet,vW.zy*s1,X.zy*s1,Y.zy*s1).g*w.x+textureGrad(uDet,vW.xy*s1,X.xy*s1,Y.xy*s1).g*w.z+.5*w.y-.5;
  if(k2>0.) fi=textureGrad(uDet,vW.zy*.17,X.zy*.17,Y.zy*.17).r*w.x+textureGrad(uDet,vW.xz*.17,X.xz*.17,Y.xz*.17).r*w.y+textureGrad(uDet,vW.xy*.17,X.xy*.17,Y.xy*.17).r*w.z-.5;
  float rk=step(vC.a,.5),cap=smoothstep(.12,.2,vC.a)*step(vC.a,.35); a*=clamp(1.+rk*(st*.5*k1*(1.-cap)+fi*1.2*k2+cap*(texture2D(uDet,vW.xz*.06+vW.y*.04).r-.5)*.8*k1),.35,1.6);
  float sun=dot(vL1,uSunW)*clamp(1.+rk*(st*.6*k1*(1.-cap)+fi*1.3*k2),.2,1.8);
  vec3 c=a*(uAmb*vL2.x+uSunC*(sun+vL2.y*.4*(uSunW.y+uSunW.z+uSunW.w)));
  c+=vec3(1.,.55,.2)*smoothstep(.6,1.,vC.a)*uLamp;
  gl_FragColor=safe(fog(c,vW));
}`;
export const farV = `attribute vec4 color; ${varW} varying vec3 vN; varying vec3 vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; vC=color.rgb; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const farF = COMMON + `${varW} varying vec3 vN,vC; void main(){
  vec3 a=pow(vC,vec3(2.2)); vec3 t=texture2D(uDet,vW.xz*.0011).rgb, u=texture2D(uDet,vW.zx*.0045+.3).rgb; float r=length(vW.xz);
  a*=1.+(t.r-.5)*.9+(u.r-.5)*.8*(1.-smoothstep(3000.,9000.,r));
  float s=max(dot(normalize(vN),uSunD),0.); vec3 c=a*(uAmb*.85+uSunC*s*dot(uSunW,vec4(1.)));
  gl_FragColor=safe(fog(c,vW)); }`;
export const treeV = COMMON.replace('vec3 skyCol','vec3 skyColUnused') .split('vec3 skyColUnused')[0] + `
uniform sampler2D uL1,uL2; attribute vec2 iT; ${varW} varying vec3 vN,vO; varying vec4 vS; varying vec2 vI;
void main(){ vec4 o=instanceMatrix*vec4(position,1.); vec4 w=modelMatrix*o; vW=w.xyz; vO=position; vI=iT; vN=normalize(mat3(instanceMatrix)*normal);
  vec2 t=vec2(instanceMatrix[3].x,-instanceMatrix[3].z)/2800.+.5; vec3 l1=texture2D(uL1,t+vec2(.0012,0.)).rgb; vec3 l2=texture2D(uL2,t+vec2(.0012,0.)).rgb; l1*=l1; l2*=l2;
  float vis=dot(min(vec4(l1,l2.r)/vec4(.10,.19,.33,.5),vec4(1.)),uSunW); vS=vec4(vis,l2.b,0.,0.); gl_Position=projectionMatrix*viewMatrix*w; }`;
export const treeF = COMMON + `${varW} varying vec3 vN,vO; varying vec4 vS; varying vec2 vI;
void main(){
  float q=texture2D(uDet,vO.xy*.23+vI.y).r*.5+texture2D(uDet,vO.zy*.31+vI.y).r*.5; vec3 n=normalize(vN+1e-6); vec3 v=normalize(cameraPosition-vW);
  float dist=distance(vW,cameraPosition); if(dist<500.&&q<.62-.55*abs(dot(n,v))) discard;
  vec3 g=vI.x<.5?mix(vec3(.105,.105,.035),vec3(.21,.165,.06),vI.y):vI.x<1.5?mix(vec3(.085,.115,.03),vec3(.27,.21,.045),vI.y*vI.y):mix(vec3(.12,.14,.05),vec3(.17,.16,.06),vI.y);
  g*=.45+1.2*q; float nl=dot(n,uSunD); float s=smoothstep(-.35,1.,nl); float back=pow(max(dot(-v,uSunD),0.),6.)*.55;
  vec3 c=g*(uAmb*(.45+.55*max(n.y*.5+.5,0.))+uSunC*vS.x*(s*.75+back));
  gl_FragColor=safe(fog(c,vW)); }`;
export const envV = `attribute vec3 color; attribute vec4 iB; ${varW} varying vec3 vN,vC; varying vec2 vU; varying vec4 vB;
void main(){
#ifdef USE_INSTANCING
  mat4 m=modelMatrix*instanceMatrix; vB=iB;
#else
  mat4 m=modelMatrix; vB=vec4(0.);
#endif
  vec4 w=m*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(m)*normal); vC=color; vU=uv; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const envF = `precision highp sampler2DArray; uniform sampler2DArray uPat; uniform vec4 uOwn; uniform float uIsOwn;` + COMMON + `${varW} varying vec3 vN,vC; varying vec2 vU; varying vec4 vB;
void main(){
  vec4 b=uIsOwn>.5?uOwn:vB; float t=1.-vU.y; vec3 a=texture(uPat,vec3(vU.x,t,floor(b.x+.5))).rgb; a*=a*vC;
  vec3 n=normalize(vN+1e-6); if(!gl_FrontFacing) n=-n; bool inside=dot(n,cameraPosition-vW)<0.; vec3 nv=inside?-n:n;
  float nl=dot(n,uSunD); if(!gl_FrontFacing) nl=-nl; vec3 on=gl_FrontFacing?n:-n; nl=dot(on,uSunD);
  vec3 c; float glow=b.y; float g=exp(-t*2.3)*1.5+.32;
  if(gl_FrontFacing){ float s=smoothstep(-.12,1.,nl); vec3 v=normalize(cameraPosition-vW); float thr=pow(max(dot(-v,uSunD),0.),3.);
    c=a*(uAmb*(.62+.38*on.y)+uSunC*(s*.62+.05+thr*.13)); { float l=dot(a,vec3(.3,.6,.1)); c+=a/(1.+l*1.6)*vec3(1.,.50,.17)*glow*g*2.3; }
    c+=vec3(1.,.9,.8)*uSunC*pow(max(dot(reflect(-v,on),uSunD),0.),24.)*.05; }
  else { float s=smoothstep(-.2,1.,nl); c=a*(uAmb*.42+uSunC*(s*.50+.09)); c+=a*vec3(1.,.58,.24)*glow*(exp(-t*1.2)*3.2+.5); }
  gl_FragColor=safe(uIsOwn>.5?c:fog(c,vW)); }`;
export const bskV = `attribute vec3 color; attribute float _ao; ${varW} varying vec3 vN,vC,vO; varying vec2 vU; varying float vA;
void main(){
#ifdef USE_INSTANCING
  mat4 m=modelMatrix*instanceMatrix;
#else
  mat4 m=modelMatrix;
#endif
  vec4 w=m*vec4(position,1.); vO=position; vW=w.xyz; vN=normalize(mat3(m)*normal); vC=color; vU=uv; vA=_ao; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const bskF = COMMON + `${varW} varying vec3 vN,vC,vO; varying vec2 vU; varying float vA; uniform sampler2D uWick; uniform float uFire,uIsOwn;
void main(){
  vec3 n=normalize(vN+1e-6); if(!gl_FrontFacing) n=-n; bool wk=vU.x>2.; vec3 a=vC; float wr=1.;
  if(wk){ vec2 uv=vU; vec3 t=texture2D(uWick,uv).rgb; a=t*.62; if(uIsOwn>.5){ float h0=texture2D(uWick,uv).g,h1=texture2D(uWick,uv+vec2(.004,.004)).g; wr=1.+(h0-h1)*1.6; } }
  else if(uIsOwn>.5){ float g=texture2D(uDet,vO.xz*3.1+vO.y*2.3).r-.5; a*=1.+g*.55; }
  float ao=mix(.18,1.,vA); vec3 v=normalize(cameraPosition-vW); float nl=max(dot(n,uSunD),0.);
  float am=uIsOwn>.5?1.2:1.; vec3 c=a*((uAmb*am+uSunC*.10)*(ao*.85+.10)*(.72+.28*n.y)+uSunC*nl*smoothstep(.12,.5,vA)*.62*wr);
  c+=uSunC*pow(max(dot(reflect(-v,n),uSunD),0.),30.)*.05*ao;
  if(uIsOwn>.5){ vec3 l=vec3(0.,3.4,0.)-vO; float d2=dot(l,l); c+=a*vec3(1.,.55,.22)*uFire*max(dot(n,normalize(l)),0.)*9./d2*mix(.4,1.,vA)*wr; c+=a*vec3(1.,.55,.22)*uFire*.10; }
  gl_FragColor=safe(uIsOwn>.5?c:fog(c,vW)); }`;
export const skyV = `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;
export const skyF = COMMON + `varying vec3 vD; uniform float uDisc;
void main(){ vec3 d=normalize(vD); vec3 c=skyCol(d);
  // 高い空の薄い雲
  if(d.y>0.){ vec2 p=d.xz/(d.y+.16); vec2 w=vec2(uTime*.0016,0.);
    float a=texture2D(uDet,p*vec2(.055,.13)+w).b, b=texture2D(uDet,p*vec2(.17,.34)+w*1.7+.2).b, e=texture2D(uDet,p*vec2(.5,.8)+w*2.).b, r=texture2D(uDet,p*vec2(1.3,2.1)).r;
    float m=a*.55+b*.30+e*.11+r*.04; float cl=smoothstep(.54,.80,m)*mix(1.,.55,smoothstep(.3,.9,d.y))*smoothstep(.015,.16,d.y);
    float s=max(dot(d,uSunD),0.); vec3 lit=mix(uHor*1.05,uGlow*1.25,clamp(pow(s,2.)*1.1+.22,0.,1.)*uGlowK); lit=mix(lit,uMid*.72,smoothstep(.62,.86,m)*.55);
    c=mix(c,lit,cl*.72); }
  float s=dot(d,uSunD); float disc=smoothstep(.99988,.99994,s); c+=uSunC*disc*28.*uDisc*smoothstep(-.004,.006,d.y); c+=uSunC*pow(max(s,0.),900.)*.55*uDisc;
  if(uAmb.b<.16){ vec3 g=floor(d*210.); float h=fract(sin(dot(g,vec3(12.99,78.23,37.7)))*43758.5); vec3 f=fract(d*210.)-.5; c+=vec3(.9,.92,1.)*step(.9975,h)*smoothstep(.35,.0,length(f))*smoothstep(.16,.06,uAmb.b)*smoothstep(.1,.5,d.y)*.8; }
  gl_FragColor=safe(c); }`;
export const flameV = `attribute vec2 iF; varying vec2 vU; varying float vK,vP; uniform float uTime,uOwnF; void main(){ vU=uv;
#ifdef USE_INSTANCING
  vec3 o=instanceMatrix[3].xyz; float sc=length(instanceMatrix[0].xyz); vK=iF.x; vP=iF.y;
#else
  vec3 o=modelMatrix[3].xyz; float sc=1.; vK=uOwnF; vP=o.x*.0+position.z;
#endif
  vec3 r=normalize(cross(vec3(0,1,0),cameraPosition-o)); vec3 w=o+r*position.x*sc+vec3(0,1,0)*position.y*sc*(.55+.45*vK); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const flameF = `varying vec2 vU; varying float vK,vP; uniform float uTime; uniform sampler2D uDet;
void main(){ if(vK<.01) discard; float y=vU.y; float n=texture2D(uDet,vec2(vU.x*.35+vP,y*.42-uTime*1.35)).b-.5; float n2=texture2D(uDet,vec2(vU.x*.9+vP*3.,y*.8-uTime*2.3)).b-.5;
  float x=(vU.x-.5)*2.+(n*1.1+n2*.7)*y; float w=mix(.20,.62,smoothstep(0.,.45,y))*(1.-pow(y,2.4)); float f=smoothstep(w,w*.12,abs(x))*smoothstep(1.,.55,y+n2*.35);
  vec3 c=mix(vec3(.25,.45,1.6),vec3(5.,2.1,.55),smoothstep(.02,.2,y)); c=mix(c,vec3(7.,5.,2.4),f*f*smoothstep(.08,.3,y)); gl_FragColor=vec4(c*f*vK,f*vK); }`;
