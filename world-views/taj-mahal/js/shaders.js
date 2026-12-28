// 空・もや・影の共通計算と、素材ごとのシェーダー。空のたまり具合(AO)は Blender(Cycles)で焼き込んだ値を頂点の色から読む。
export const COMMON = /* glsl */`
uniform vec3 uZen,uMid,uHor,uGlow,uAmb,uSunC,uSunD,uGnd,uGlowD; uniform float uHaze,uMist,uTime,uGlowK,uClipY,uNight; uniform sampler2D uDet;
vec4 safe(vec3 c){ if(!(c.r<1e4&&c.g<1e4&&c.b<1e4)) c=uHor; return vec4(clamp(c,0.,40.),1.); }
vec3 skyCol(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(uHor,uMid,smoothstep(0.,.26,y)); c=mix(c,uZen,smoothstep(.12,.9,y));
  vec2 h=normalize(d.xz+1e-5),sh=normalize(uGlowD.xz+1e-5); float az=dot(h,sh)*.5+.5;
  c=mix(c,uGlow,pow(az,6.)*exp(-y*5.)*.8*uGlowK); float s=max(dot(d,normalize(uGlowD+vec3(0,.015,0))),0.); c+=uGlow*(pow(s,10.)*.14+pow(s,70.)*.4)*uGlowK; return c;
}
float layer(float y0,float y1,float dist,float H){ float dy=y1-y0; float a=exp(-max(y0,-40.)/H),b=exp(-max(y1,-40.)/H); return abs(dy)<.5? a*dist : H*(a-b)/dy*dist; }
vec3 fog(vec3 col,vec3 wp){
  vec3 v=wp-cameraPosition; float dist=length(v); vec3 d=v/max(dist,1e-3); float n=texture2D(uDet,wp.xz*.0021+uTime*.0009).b*.65+texture2D(uDet,wp.xz*.0057-uTime*.0013).b*.35;
  float tau=2.9e-4*uHaze*layer(cameraPosition.y,wp.y,dist,260.); tau+=.0042*uMist*smoothstep(.34,.72,n)*layer(cameraPosition.y+6.,wp.y+6.,min(dist,1500.),7.);
  float f=1.-exp(-tau); vec3 fc=skyCol(normalize(vec3(d.x,max(d.y,0.)*.4+.012,d.z)))*mix(.86,1.04,max(dot(d,uGlowD),0.)); return mix(col,fc,f);
}
`;
export const SHADOW = /* glsl */`
uniform highp sampler2DShadow uSA,uSB; uniform mat4 uMA,uMB; uniform vec2 uTx;
float pcf(highp sampler2DShadow s,vec3 c,float t){ // 円状に散らした8点の平均で、影の縁をなめらかに
  float r=0.; r+=texture(s,c+vec3(.62,.25,0.)*t); r+=texture(s,c+vec3(-.25,.62,0.)*t); r+=texture(s,c+vec3(-.62,-.25,0.)*t); r+=texture(s,c+vec3(.25,-.62,0.)*t);
  r+=texture(s,c+vec3(1.35,1.5,0.)*t); r+=texture(s,c+vec3(-1.5,1.35,0.)*t); r+=texture(s,c+vec3(-1.35,-1.5,0.)*t); r+=texture(s,c+vec3(1.5,-1.35,0.)*t); r*=.125; return smoothstep(.06,.94,r); }
float shadow(vec3 p,vec3 n){ vec3 a=(uMA*vec4(p+n*.06,1.)).xyz; if(all(greaterThan(a,vec3(.01)))&&all(lessThan(a,vec3(.99)))) return pcf(uSA,a-vec3(0.,0.,.0004),uTx.x);
  vec3 b=(uMB*vec4(p+n*.32,1.)).xyz; if(all(greaterThan(b,vec3(.01)))&&all(lessThan(b,vec3(.99)))) return pcf(uSB,b-vec3(0.,0.,.0007),uTx.y); return 1.; }
`;
const W = 'varying vec3 vW;', CLIP = 'if(vW.y<uClipY) discard;';
// centroid: 輪郭の画素で、向きや陰りの値が三角形の外へはみ出さないようにする
export const stoneV = `attribute vec4 color; ${W} centroid varying vec3 vN; varying vec2 vU; centroid varying vec4 vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; vU=uv; vC=color; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const stoneF = COMMON + SHADOW + `${W} centroid varying vec3 vN; varying vec2 vU; centroid varying vec4 vC; uniform sampler2D uMap,uNrm; uniform float uMarble,uPolish,uRelief; uniform sampler2D uStone; uniform vec2 uMeter;
// 法線マップ:石の彫り・目地・石ごとのわずかな傾き
vec3 relief(vec3 n,float dist){ vec3 a=dFdx(vW),b=dFdy(vW); vec2 p=dFdx(vU),q=dFdy(vU); vec3 b1=cross(b,n),a1=cross(n,a); vec3 T=b1*p.x+a1*q.x,B=b1*p.y+a1*q.y; float m=max(dot(T,T),dot(B,B)); if(!(m>1e-20)) return n;
  vec3 t=texture2D(uNrm,vU).xyz*2.-1.; t.xy*=uRelief*(1.-.7*smoothstep(30.,140.,dist)); return normalize((T*t.x+B*t.y)*inversesqrt(m)+n*max(t.z,.05)); }
void main(){ ${CLIP}
  // 裏表は、なめらかにした向きでなく実際の面で決める(丸い縁が白く光るのを防ぐ)
  vec3 n=normalize(vN+1e-6); vec3 v=normalize(cameraPosition-vW); vec3 fc=cross(dFdx(vW),dFdy(vW)); if(dot(fc,v)<0.) fc=-fc; if(dot(n,fc)<0.) n=-n; float dist=distance(cameraPosition,vW); vec3 g0=n; if(uRelief>0.) n=relief(n,dist);
  vec4 vc=clamp(vC,0.,1.); vec3 a=texture2D(uMap,vU).rgb*vc.rgb; float ao=vc.a*vc.a*.955+.045; // 輪郭で補間が範囲外に出ると白く光るので抑える
  float d1=texture2D(uDet,(abs(n.y)>.6?vW.xz:vec2(vW.x+vW.z,vW.y))*.23).b-.5,d2=texture2D(uDet,(abs(n.y)>.6?vW.xz:vec2(vW.x+vW.z,vW.y))*.021+.3).b-.5; a*=1.+d1*mix(.10,.025,uMarble)*(1.-smoothstep(20.,120.,dist))+d2*mix(.16,.09,uMarble);
  if(dist<14.){ float g=texture2D(uDet,(abs(g0.y)>.6?vW.xz:vec2(vW.x+vW.z,vW.y))*2.3).b-.5; a*=1.+g*.16*(1.-uMarble)*(1.-smoothstep(5.,14.,dist)); } // 近くでは石の粒
  if(uMeter.x>0.&&dist<40.){ vec2 m=vU*uMeter; float s1=texture2D(uStone,m*.91).r-.5,s2=texture2D(uStone,mat2(.80,.60,-.60,.80)*m*.31+.37).r-.5; a*=1.+(s1*.20*(1.-smoothstep(6.,22.,dist))+s2*.13)*(1.-smoothstep(22.,40.,dist)); } // 磨いた大理石の細かい筋
  float nl=dot(n,uSunD); float sh=nl>0.&&dot(g0,uSunD)>-.05?shadow(vW,g0):0.;
  vec3 sky=uAmb*ao*(.80+.20*n.y+.35*dot(n-g0,normalize(vec3(uGlowD.x,.9,uGlowD.z))))+uGnd*ao*max(.42-.42*n.y,0.)*.34*dot(uAmb+uSunC*.4,vec3(.33));
  vec3 c=a*(sky+uSunC*max(nl,0.)*sh);
  // 大理石は光を少し通す:影の際をやわらかく、暖かく
  c+=uMarble*a*uSunC*vec3(1.,.80,.62)*(.055*ao+.05*smoothstep(-.35,.25,nl)*(1.-max(nl,0.))*ao);
  vec3 r=reflect(-v,n); float f=.03+.32*pow(1.-clamp(dot(n,v),.06,1.),5.); c+=uPolish*(skyCol(vec3(r.x,abs(r.y),r.z))*f*ao+uSunC*sh*pow(max(dot(r,uSunD),0.),48.)*.35);
  gl_FragColor=safe(fog(c,vW)); }`;
export const goldF = COMMON + SHADOW + `${W} centroid varying vec3 vN; varying vec2 vU; centroid varying vec4 vC; void main(){ ${CLIP} vec3 n=normalize(vN+1e-6),v=normalize(cameraPosition-vW); if(dot(n,v)<0.)n=-n; vec3 r=reflect(-v,n); vec3 a=vec3(.86,.60,.26)*clamp(vC.rgb,0.,1.);
  vec3 e=r.y>0.?skyCol(r):uGnd*.35*dot(uAmb,vec3(.6)); vec3 c=a*(e*(.35+.65*clamp(vC.a,0.,1.))+uSunC*(pow(max(dot(r,uSunD),0.),22.)*2.2+max(dot(n,uSunD),0.)*.25)); gl_FragColor=safe(fog(c,vW)); }`;
export const groundF = COMMON + SHADOW + `${W} uniform sampler2D uMap; void main(){ ${CLIP} vec2 q=abs(vec2(vW.x,vW.z-204.)); if((q.x<2.5&&q.y>16.3&&vW.z>58.6&&vW.z<349.9)||(q.y<2.5&&q.x>16.3&&q.x<145.9)) discard; float dist=distance(cameraPosition,vW); vec2 t=vec2((vW.x+150.)/300.,1.-(vW.z-55.9)/300.); vec3 a=texture2D(uMap,t).rgb; vec3 d=texture2D(uDet,vW.xz*.31).rgb-.5,e=texture2D(uDet,vW.xz*1.7).rgb-.5;
  float gr=smoothstep(.0,.06,a.g-a.r); float k=1.-smoothstep(12.,90.,dist); a*=1.+(d.b*.45+e.b*.9*gr+e.r*.3*(1.-gr))*k+(texture2D(uDet,vW.xz*.013).b-.5)*.3; vec3 n=vec3(0.,1.,0.);
  float sh=shadow(vW,n); vec3 c=a*(uAmb*.92+uSunC*max(uSunD.y,0.)*sh); vec3 v=normalize(vW-cameraPosition); c+=a*uSunC*gr*sh*pow(max(dot(v,uSunD),0.),5.)*.5; gl_FragColor=safe(fog(c,vW)); }`;
export const landV = `attribute vec4 color; ${W} varying vec3 vN,vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; vC=color.rgb; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const landF = COMMON + `${W} varying vec3 vN,vC; void main(){ ${CLIP} vec3 a=pow(vC,vec3(2.2)); float dist=distance(cameraPosition,vW); float d=texture2D(uDet,vW.xz*.0031).b-.5,e=texture2D(uDet,vW.xz*.027).b-.5,f=texture2D(uDet,vW.xz*.6).b-.5; a*=1.+d*.8+e*.7+f*.7*(1.-smoothstep(15.,140.,dist)); float wet=smoothstep(-6.9,-7.6,vW.y); a*=1.-.45*wet;
  vec3 c=a*(uAmb*.95+uSunC*max(dot(normalize(vN),uSunD),0.)); gl_FragColor=safe(fog(c,vW)); }`;
export const treeV = `attribute vec2 iT; ${W} varying vec3 vN,vO; varying vec2 vI; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; vO=position; vI=iT; vN=normalize(mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
export const treeF = COMMON + `${W} varying vec3 vN,vO; varying vec2 vI; void main(){ ${CLIP}
  float s=vI.x>.5?.55:.34; float q1=texture2D(uDet,vO.xy*s+vI.y).b*.5+texture2D(uDet,vO.zy*s*1.3+vI.y).b*.5,q2=texture2D(uDet,vO.xy*s*3.1+vI.y).b*.5+texture2D(uDet,vO.zy*s*2.7).b*.5; float q=(q1*.45+q2*.55-.5)*1.5+.5; vec3 n=normalize(vN+1e-6),v=normalize(cameraPosition-vW); float dist=distance(vW,cameraPosition);
  float rr=length(vO.xz); bool cy=vI.x>.5&&vI.x<1.5; bool tr=vI.x<.5?vO.y<3.4&&rr<.6:cy&&(rr<.27&&vO.y<1.4); if(!tr&&dist<260.&&q<.60-(cy?1.12:vI.x>.5?.9:.62)*abs(dot(n,v))) discard;
  float bark=tr?texture2D(uDet,vec2(atan(vO.x,vO.z)*1.9,vO.y*.55+vI.y)).b:0.; if(cy&&!tr) q=mix(q,texture2D(uDet,vec2(atan(vO.x,vO.z)*2.4,vO.y*.42+vI.y)).b,.45); if(cy&&!tr&&dist<60.) q+=(texture2D(uDet,vec2(atan(vO.x,vO.z)*7.,vO.y*1.6+vI.y)).g-.5)*.9*(1.-smoothstep(25.,60.,dist));
  vec3 g=tr?vec3(.17,.125,.088)*(.45+1.1*bark):vI.x<.5?mix(vec3(.050,.082,.020),vec3(.125,.150,.035),vI.y):vI.x<1.5?mix(vec3(.030,.060,.020),vec3(.050,.085,.026),vI.y):vec3(.05,.095,.025); g*=tr?1.:.35+1.3*q;
  float h=cy?smoothstep(-.4,4.6,vO.y):vI.x<.5?smoothstep(2.,9.,vO.y):smoothstep(-.5,2.5,vO.y); float nl=dot(n,uSunD),b=pow(max(dot(-v,uSunD),0.),6.)*.5; vec3 c=g*(uAmb*(.35+.65*max(n.y*.5+.5,0.))*mix(.55,1.1,h)+uSunC*(smoothstep(-.3,1.,nl)*.8*mix(.55,1.,h)+b)); gl_FragColor=safe(fog(c,vW)); }`;
export const waterV = `uniform mat4 uMir; ${W} varying vec4 vR; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vR=uMir*w; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const waterF = COMMON + `uniform sampler2D uRef; uniform float uMirY; ${W} varying vec4 vR; void main(){ ${CLIP}
  vec3 vv=cameraPosition-vW; float dist=length(vv); vec3 v=vv/dist; float river=step(vW.y,-5.); vec2 p=vW.xz; float s=mix(.55,.05,river);
  vec2 a=texture2D(uDet,p*s*vec2(1.,1.4)+vec2(uTime*.012,uTime*.02)).bg-.5,b=texture2D(uDet,p*s*2.7-vec2(uTime*.021,-uTime*.013)).gb-.5; vec2 w=(a+b*.6);
  vec3 n=normalize(vec3(w.x*mix(.018,.06,river),1.,w.y*mix(.018,.06,river))); float f=.03+.97*pow(1.-max(dot(n,v),0.),5.); f=mix(f,1.,.16);
  vec2 uv=vR.xy/vR.w*.5+.5; vec2 o=w*mix(.010,.030,river)*min(1.,mix(9.,60.,river)/dist+.12); vec3 r;
  if(abs(vW.y-uMirY)<.4){ r=texture2D(uRef,uv+o*vec2(.5,1.)).rgb; if(river>.5) r=(r+texture2D(uRef,uv+o*vec2(.4,2.2)+vec2(0.,.004)).rgb+texture2D(uRef,uv+o*vec2(.7,-1.6)-vec2(0.,.005)).rgb)/3.; } else { vec3 rd=reflect(-v,n); r=skyCol(vec3(rd.x,abs(rd.y),rd.z)); }
  vec3 deep=mix(vec3(.030,.060,.050),vec3(.055,.065,.052),river)*(uAmb+uSunC*max(uSunD.y,0.)*.6); vec3 rd=reflect(-v,n); vec3 c=mix(deep,r,f)+uSunC*pow(max(dot(rd,uSunD),0.),420.)*(1.+2.*river)*step(.02,uSunD.y);
  gl_FragColor=safe(fog(c,vW)); }`;
export const skyV = `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;
export const skyF = COMMON + `varying vec3 vD; uniform float uDisc,uStar; uniform vec3 uMoonD; uniform float uMoonK;
void main(){ vec3 d=normalize(vD); vec3 c=skyCol(d);
  if(uStar>.01&&d.y>0.){ vec3 g=floor(d*230.); float h=fract(sin(dot(g,vec3(12.99,78.23,37.7)))*43758.5); vec3 f=fract(d*230.)-.5; c+=vec3(.9,.93,1.)*smoothstep(.9965,1.,h)*smoothstep(.4,.0,length(f))*uStar*smoothstep(.06,.4,d.y)*1.2; }
  if(d.y>0.){ vec2 p=d.xz/(d.y+.18); vec2 w=vec2(uTime*.0012,0.); float a=texture2D(uDet,p*vec2(.11,.045)+w).b,b=texture2D(uDet,p*vec2(.31,.16)+w*1.7+.2).b,e=texture2D(uDet,p*vec2(.8,.5)+w*2.).b; float m=a*.56+b*.31+e*.13; float cl=smoothstep(.55,.82,m)*smoothstep(.02,.18,d.y)*mix(1.,.5,smoothstep(.3,.9,d.y));
    float s=max(dot(d,uGlowD),0.); vec3 lit=mix(uHor*1.05,uGlow*1.2,clamp(pow(s,2.)+.2,0.,1.)*uGlowK); c=mix(c,mix(lit,uMid*.75,smoothstep(.62,.86,m)*.5),cl*.6*(1.-.5*uNight)); }
  float s=dot(d,uGlowD); c+=uSunC*smoothstep(.99988,.99994,s)*26.*uDisc*smoothstep(-.004,.006,d.y)+uSunC*pow(max(s,0.),900.)*.5*uDisc;
  float mm=dot(d,uMoonD); vec3 mc=vec3(.95,.97,1.); float disc=smoothstep(.99990,.99993,mm); vec3 q=normalize(cross(uMoonD,vec3(0,1,0))); vec2 mp=vec2(dot(d,q),dot(d,cross(q,uMoonD)))*42.; float mar=texture2D(uDet,mp*.22+.35).b; c=mix(c,mc*(2.6-1.7*smoothstep(.45,.75,mar)),disc*uMoonK); c+=vec3(.55,.66,.95)*(pow(max(mm,0.),240.)*.22+pow(max(mm,0.),2600.)*.4)*uMoonK;
  gl_FragColor=safe(c); }`;
