// 空・もや・灯り・石積みの見え方。全部の素材が同じ空(U)を使う
import * as THREE from 'three';
const V = (...a) => new THREE.Vector3(...a);
// 乱数の表。前に画素ごとに計算していた値と同じ
const mul = Math.imul, mix = (x, y, z) => { let n = mul(x ^ y ^ z, 1597334673); n ^= n >>> 15; n = mul(n, 2246822519); return n ^ (n >>> 13); };
const table = (T, n, ...d) => { const t = new T(n, ...d); t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
const n3 = () => { const a = new Uint8Array(64 ** 3); for (let z = 0, i = 0; z < 64; z++) for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) a[i++] = mix(mul(x, 1597334673), mul(y, 3812015801), mul(z, 2798796415)) >>> 24; return table(THREE.Data3DTexture, a, 64, 64, 64); };
const n2 = () => { const a = new Uint8Array(65536); for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 256; x++) a[i++] = mix(mul(x, 1597334673), mul(y, 3812015801), 0) >>> 24; return table(THREE.DataTexture, a, 256, 256); };
export const U = { uN3: { value: n3() }, uN2: { value: n2() }, uZen: { value: V() }, uHor: { value: V() }, uAnti: { value: V() }, uSunC: { value: V() }, uSunD: { value: V(0, 1, 0) }, uTime: { value: 0 }, uOff: { value: 100 }, uLamp: { value: 1 }, uLampC: { value: V(1, .56, .2) }, uLP: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -99, 0, 0)) }, uMist: { value: .012 }, uStar: { value: 1 }, uIro: { value: null }, uTaka: { value: null }, uRefl: { value: null }, uRM: { value: new THREE.Matrix4() }, uHasRefl: { value: 1 }, uSky: { value: 1 } };
export const SKY = `uniform vec3 uZen,uHor,uAnti,uSunC,uSunD;uniform float uTime,uMist,uStar;uniform sampler2D uN2;
float h1(vec2 p){uvec2 q=uvec2(ivec2(floor(p+.5)))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2246822519u;return float(n>>8)/16777215.;}
float vn2(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uN2,(i+f+.5)/256.,0.).r;}
vec3 skyBase(vec3 d){float y=max(d.y,0.);vec2 s=normalize(uSunD.xz+1e-5);float c=clamp(dot(normalize(d.xz+1e-5),s)*.5+.5,0.,1.);vec3 h=mix(uAnti,uHor,pow(c,2.2));return mix(h,uZen,pow(1.-exp(-y*3.4),.8));}
vec3 haze(vec3 c,vec3 w){vec3 v=w-cameraPosition;float D=length(v);vec3 d=v/max(D,1e-3);float H=5.,y0=max(cameraPosition.y,0.)/H,y1=max(w.y,0.)/H,k=y1-y0,a=abs(k)<.02?exp(-y0):(exp(-y0)-exp(-y1))/k;float n=.75+.5*vn2(w.xz*.02+vec2(uTime*.03,0.));float T=exp(-D*(uMist*a*n+.0003));vec3 f=skyBase(normalize(vec3(d.x,.03,d.z)));float s=max(dot(d,uSunD),0.);f+=uSunC*(pow(s,8.)*.10+pow(s,40.)*.16);return mix(f,c,T);}`;
const LAMP = `uniform vec4 uLP[4];uniform vec3 uLampC;uniform float uLamp;vec3 lampSum(vec3 w,vec3 n){vec3 s=vec3(0.);for(int i=0;i<4;i++){vec3 v=uLP[i].xyz-w;float D=dot(v,v);s+=max(dot(n,v/sqrt(D))*.8+.2,0.)*uLP[i].w/(D+.5);}return s*uLampC*uLamp;}`;
// 石像・灯具などの素材に、もやと近くの灯りを足す
export function airy(lamp = true) {
  return s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wq_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq_=instanceMatrix*wq_;\n#endif\nvWp=(modelMatrix*wq_).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;' + SKY + LAMP).replace('#include <opaque_fragment>', (lamp ? 'outgoingLight+=diffuseColor.rgb*lampSum(vWp,inverseTransformDirection(normal,viewMatrix));' : '') + '\n#include <opaque_fragment>').replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb=haze(gl_FragColor.rgb,vWp);\n#include <tonemapping_fragment>');
  };
}
// 橋・塔・町の素材: 模様の板12枚 + 頂点の色・空の明るさ・灯り
export function buildMat(lampK) {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, shadowSide: THREE.DoubleSide, side: THREE.DoubleSide }), air = airy(false);
  m.onBeforeCompile = s => {
    air(s); s.uniforms.uLK = { value: lampK };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aM,aA,aL;attribute vec2 aU;attribute vec3 aC;flat varying int vM;varying vec2 vU;varying vec3 vC;varying vec2 vAL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=int(aM+.5);vU=aU;vC=aC*aC*4.;vAL=vec2(aA*aA,aL*aL);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray;uniform sampler2DArray uIro,uTaka;uniform float uLK,uOff;flat varying int vM;varying vec2 vU;varying vec3 vC;varying vec2 vAL;float AOv;`)
      .replace('#include <color_fragment>', `vec3 tc=vec3(vU,float(vM));vec3 ir=texture(uIro,tc).rgb;vec4 tk=texture(uTaka,tc);AOv=vM==10?max(vAL.x,.16):vAL.x;float DD=distance(cameraPosition,vWp);float rg=.9,mt=0.;
 float q1=h1(floor(vU)+floor(tk.g*61.)*vec2(7.,13.));bool st=vM==0||vM==1||vM==2||vM==5;if(st)ir*=mix(1.,.72+.56*q1,smoothstep(260.,60.,DD)*.9);
 vec2 wp=vWp.xz+vWp.y*vec2(.7,1.3);float big=vn2(wp*.23)*.6+vn2(wp*.9)*.4;ir*=.80+.40*big;
 if(vM==0||vM==3){float so=smoothstep(.52,.80,vn2(wp*.31+9.)*.6+vn2(vec2(wp.x*2.3,vWp.y*.35))*.4);ir=mix(ir,vec3(.052,.050,.050),so*.55);rg=.88;}
 if(vM==1){rg=mix(.62,.86,tk.r*.2+big*.6);}if(vM==2)rg=.62;if(vM==4)rg=.95;if(vM==6)rg=.7;if(vM==7)rg=.14;if(vM==8){rg=.42;mt=.35;}if(vM==9){rg=.30;mt=1.;}if(vM==10)rg=1.;
 diffuseColor.rgb=ir*vC;`)
      .replace('#include <normal_fragment_maps>', `{float bf=smoothstep(42.,6.,DD)*(vM==9||vM==7?0.:1.);if(bf>0.){vec2 ux=dFdx(vU),uy=dFdy(vU);float hx=texture(uTaka,vec3(vU+ux,float(vM))).r-tk.r,hy=texture(uTaka,vec3(vU+uy,float(vM))).r-tk.r;vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),r1=cross(py,normal),r2=cross(normal,px);float dt=dot(px,r1),K=vM==1?.045:vM==0?.050:vM==5?.05:.022;vec3 g=sign(dt)*(hx*r1+hy*r2)*K*bf;normal=normalize(abs(dt)*normal-g+normal*1e-9);}}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mt;')
      .replace('#include <aomap_fragment>', `float ao=.085+.915*min(1.,pow(AOv*1.55,.9));reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=min(1.,ao*1.2);`)
      .replace('#include <opaque_fragment>', `float on=smoothstep(uOff+9.,uOff-9.,vWp.x);outgoingLight+=diffuseColor.rgb*uLampC*uLamp*vAL.y*uLK*on*1.25;
 if(vM==7){float hh=h1(floor(vWp.xz*.37)+floor(vWp.y*.31)*17.);outgoingLight+=uLampC*vec3(1.,.9,.8)*step(.86,hh)*uLamp*.55*(.5+.5*fract(hh*91.));}
 #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'machi'; return m;
}
export const skyMat = () => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: `varying vec3 vD;uniform float uSky;${SKY}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn2(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}
void main(){vec3 d=normalize(vD);vec3 c=skyBase(d);float m=max(dot(d,uSunD),0.);c+=uSunC*(pow(m,8.)*.10+pow(m,60.)*.30+pow(m,1500.)*3.*uSky);
 if(d.y>.01){vec2 p=d.xz/(d.y+.12);float n=fb(p*vec2(.5,1.6)+vec2(uTime*.002,3.)),k=smoothstep(.46,.78,n)*smoothstep(.02,.16,d.y)*.72;float l=pow(m*.5+.5,3.);vec3 cl=mix(skyBase(normalize(vec3(d.x,.12,d.z))),uHor*1.25+uSunC*.10,l*smoothstep(.75,.05,d.y));c=mix(c,cl,k);
  if(uStar>0.){vec3 a=abs(d);vec2 q=a.y>max(a.x,a.z)?d.xz/a.y:a.x>a.z?d.yz/a.x+7.:d.xy/a.z+13.;q*=95.;vec2 i=floor(q),f=fract(q)-.5;float h=h1(i),r=length(f-(vec2(h1(i+3.),h1(i+9.))-.5)*.7);c+=vec3(.5,.55,.65)*step(.975,h)*smoothstep(.10,.0,r)*pow(fract(h*331.),3.)*uStar*(1.-k)*smoothstep(.05,.4,d.y);}}
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
export const waterMat = () => new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}', fragmentShader: `varying vec3 vW;uniform sampler2D uRefl;uniform mat4 uRM;uniform float uHasRefl;${SKY}
float wv(vec2 p){return vn2(p*vec2(.35,.9)+uTime*vec2(.05,.22))*.9+vn2(p*vec2(1.1,2.3)-uTime*vec2(.12,-.35))*.42+vn2(p*vec2(3.1,4.7)+uTime*vec2(.3,.6))*.16;}
void main(){vec3 v=cameraPosition-vW;float D=length(v);v/=D;float e=.06+D*.0016;vec2 p=vW.xz;float a=wv(p),f=smoothstep(900.,40.,D);vec3 n=normalize(vec3(-(wv(p+vec2(e,0.))-a)/e*.06*f,1.,-(wv(p+vec2(0.,e))-a)/e*.06*f));vec3 r=reflect(-v,n);r.y=abs(r.y);vec3 s=skyBase(r);float sd=max(dot(r,uSunD),0.);s+=uSunC*(pow(sd,8.)*.10+pow(sd,60.)*.3+pow(sd,420.)*5.);
 if(uHasRefl>.5){vec4 q=uRM*vec4(vW,1.);vec2 u=q.xy/q.w+n.xz*vec2(.22,.5)*min(1.,16./D+.3);vec4 t=texture2D(uRefl,clamp(u,.002,.998));s=mix(s,t.rgb,t.a);}
 float F=.03+.97*pow(1.-max(dot(n,v),0.),5.);vec3 b=(uZen*.35+mix(uHor,uAnti,.6)*.25)*vec3(.20,.24,.17)+uSunC*max(uSunD.y,0.)*vec3(.020,.026,.016);vec3 c=mix(b,s,clamp(F*1.08+.06,0.,1.));
 gl_FragColor=vec4(haze(c,vW),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
export const glowMat = () => new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec2 c;uniform float uOff;varying vec2 vQ;varying float vA;void main(){vQ=c;vec4 w=instanceMatrix*vec4(0.,0.,0.,1.);vA=smoothstep(uOff+2.,uOff-2.,w.x);vec4 p=viewMatrix*w;float s=1.25+min(-p.z*.010,1.6);p.xyz*=max(.1,1.+.5/p.z);p.xy+=c*s;gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec2 vQ;varying float vA;uniform vec3 uLampC;uniform float uLamp;void main(){float r=length(vQ);if(r>1.)discard;float g=pow(1.-r,3.)*.38+exp(-r*r*70.)*2.4;gl_FragColor=vec4(uLampC*vec3(1.,1.05,1.15)*g*uLamp*vA,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
