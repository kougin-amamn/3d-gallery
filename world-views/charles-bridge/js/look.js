// 石像の素材(石像の試作ページと同じ計算の模様)
import * as THREE from 'three';
// むら模様は、あらかじめ計算した乱数の表(uN3)を引く。画素ごとに計算すると内蔵グラフィックスで重く、準備に数秒止まる
const NOISE=`uniform sampler3D uN3;float vn(vec3 p){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uN3,(i+f+.5)/64.,0.).r;}
float fb(vec3 p){return vn(p)*.5+vn(p*2.03+7.)*.28+vn(p*4.1+3.)*.15+vn(p*8.3+1.)*.07;}`;
const plain={value:0};
export const LOOK={
 bronze:{r:.62,m:.3,bump:.0011,f:240,c:`float st=fb(vec3(vP.x*30.,vP.y*2.2,vP.z*30.)),bl=fb(vP*5.),bm=fb(vP*17.+3.),fi=fb(vP*70.+8.);
  float ex=.40+(vA-.62)*1.25+vO.y*.26+(st-.5)*1.9+(bl-.5)*.9+(bm-.5)*.8+min(vC,0.)*.9;
  vec3 dk=vec3(.020,.026,.024),um=vec3(.045,.066,.057),g1=vec3(.080,.165,.140),g2=vec3(.165,.310,.255),g3=vec3(.310,.460,.375);
  col=mix(dk,um,smoothstep(.05,.30,ex));col=mix(col,g1,smoothstep(.22,.48,ex));col=mix(col,g2,smoothstep(.44,.72,ex));col=mix(col,g3,smoothstep(.70,1.05,ex+(fi-.5)*.5)*.85);
  float pit=smoothstep(.60,.70,fb(vP*46.+21.))*smoothstep(.42,.60,bm+(bl-.5)*.6);col=mix(col,dk*1.3,pit*.72);
  float rub=smoothstep(.28,.75,vC)*smoothstep(.45,.62,bm+(st-.5)*.7);col=mix(col,vec3(.120,.140,.110),rub*.5);
  rg=mix(.50,.86,smoothstep(.2,.7,ex));rg=mix(rg,.36,rub);mt=mix(.18,.03,smoothstep(.2,.55,ex));mt=mix(mt,.6,rub*.8);`},
 patina:{r:.70,m:.1,bump:.0008,f:220,c:`float st=fb(vec3(vP.x*26.,vP.y*2.,vP.z*26.)),bl=fb(vP*4.5),bm=fb(vP*18.+3.),fi=fb(vP*80.);
  float ex=.52+(vA-.66)*1.0+vO.y*.18+(st-.5)*1.1+(bl-.5)*.7+(bm-.5)*.5+min(vC,0.)*.7;
  col=mix(vec3(.030,.040,.034),vec3(.095,.150,.120),smoothstep(.10,.42,ex));col=mix(col,vec3(.180,.290,.248),smoothstep(.38,.72,ex));col=mix(col,vec3(.290,.410,.355),smoothstep(.70,1.10,ex+(fi-.5)*.4)*.8);
  rg=mix(.55,.85,smoothstep(.2,.7,ex));mt=mix(.15,.03,smoothstep(.2,.5,ex));`},
 marble:{r:.55,m:0,bump:.0006,f:160,c:`float n=fb(vP*3.2+fb(vP*6.)*1.4),n2=fb(vP*15.),v=abs(fb(vP*2.6+fb(vP*5.)*1.8)-.5),fl=fb(vP*55.);
  col=mix(vec3(.300,.165,.130),vec3(.520,.350,.285),smoothstep(.3,.7,n));col=mix(col,vec3(.680,.560,.480),smoothstep(.56,.70,n2)*.5);col=mix(col,vec3(.72,.64,.57),(1.-smoothstep(.0,.030,v))*.6);col*=.86+.28*fl;
  float so=clamp((.80-vA)*1.3+(fb(vec3(vP.x*9.,vP.y*1.2,vP.z*9.))-.50)*1.6,0.,1.);col=mix(col,vec3(.10,.085,.075),so*.6);rg=.42+.3*n2+.2*so;`},
 gold:{r:.28,m:1,bump:0,f:1,c:`col=vec3(.93,.62,.20)*(.86+.2*fb(vP*30.));rg=.26+.18*fb(vP*50.);`},
 sandstone:{r:.92,m:0,bump:.0016,f:210,c:`float n=fb(vP*5.),n2=fb(vP*21.+4.),st=fb(vec3(vP.x*11.,vP.y*1.6,vP.z*11.));vec3 s=mix(vec3(.250,.222,.195),vec3(.400,.358,.312),clamp(n*1.3-.1+vC*.18,0.,1.));s*=.88+.24*n2;
  float up=smoothstep(.05,.75,vO.y),gr=clamp(up*1.6*smoothstep(.34,.60,fb(vP*4.+9.)+.12)+smoothstep(.55,.72,fb(vP*3.1+2.))*.45,0.,1.);float so=clamp((.86-vA)*1.15+(st-.46)*3.0+(n-.5)*1.6-vC*.40+smoothstep(.80,1.65,vP.y+(n-.5)*.6)*.45+up*.35,0.,1.);
  s=mix(s,vec3(.115,.115,.105),so*.80);s=mix(s,vec3(.205,.225,.095),gr*.80);col=s;`},
 sootstone:{r:.90,m:0,bump:.0016,f:190,c:`float n=fb(vP*5.),n2=fb(vP*23.+4.),st=fb(vec3(vP.x*13.,vP.y*1.5,vP.z*13.));vec3 s=mix(vec3(.150,.134,.114),vec3(.310,.275,.228),clamp(n*1.3-.1+vC*.2,0.,1.));
  float up=smoothstep(.05,.75,vO.y),so=clamp((.88-vA)*.7+(st-.44)*3.2+(n-.5)*1.3-vC*.45+up*.40+.60,0.,1.);s=mix(s,vec3(.046,.048,.051),so*.90);
  float gr=smoothstep(.45,.95,up)*smoothstep(.46,.66,fb(vP*4.+9.));s=mix(s,vec3(.095,.105,.050),gr*.6);float wh=smoothstep(.66,.74,fb(vP*33.+11.))*smoothstep(.50,.66,fb(vP*4.+30.));s=mix(s,vec3(.42,.40,.36),wh*.6);col=s*(.85+.3*n2);rg=mix(.92,.74,so);`},
 darkstone:{r:.95,m:0,bump:.0022,f:150,c:`float n=fb(vP*6.),n2=fb(vP*30.);col=mix(vec3(.085,.070,.055),vec3(.24,.185,.125),smoothstep(.35,.75,n+vC*.1))*(.8+.4*n2);`}};
LOOK.kuroishi={...LOOK.sootstone,c:LOOK.sootstone.c.replace('wh*.6','wh*.12').replace('gr*.6','gr*.15')+'col*=vec3(.55,.58,.63);'};LOOK.darkbronze={...LOOK.bronze,c:LOOK.bronze.c.replace('pit*.72','pit*.2')+'col=mix(vec3(dot(col,vec3(.33))),col,.62)*.62;'};
LOOK.iron={r:.5,m:.55,bump:.0006,f:200,c:`float n=fb(vP*40.);col=mix(vec3(.030,.033,.038),vec3(.075,.080,.088),n);rg=.42+.3*n;`};LOOK.horn={r:.6,m:0,bump:.0004,f:160,c:`float n=fb(vec3(vP.x*60.,vP.y*8.,vP.z*60.));col=mix(vec3(.20,.17,.12),vec3(.46,.42,.34),clamp(n+vC*.3,0.,1.));`};
LOOK.mathastone={...LOOK.sandstone,c:LOOK.sandstone.c.replace('gr*.80','gr*.28')+'col*=mix(vec3(.70,.68,.67),vec3(.34,.34,.35),smoothstep(.42,.66,fb(vP*1.7+5.)+(.8-vA)*.5));'};LOOK.ivostone={...LOOK.mathastone,c:LOOK.mathastone.c+'col*=vec3(1.06,1.05,1.03);'};LOOK.vinstone={...LOOK.mathastone,c:LOOK.mathastone.c+'col=mix(vec3(dot(col,vec3(.33))),col,.62)*vec3(.72,.74,.74);'};LOOK.barstone={...LOOK.mathastone,c:LOOK.mathastone.c+'col*=vec3(1.12,1.04,.95);'};LOOK.vinwhite={...LOOK.mathastone,c:LOOK.mathastone.c+'col=mix(col,vec3(dot(col,vec3(.33)))*vec3(1.0,.95,.88),.6)*2.3;'};LOOK.iwastone={...LOOK.mathastone,c:LOOK.mathastone.c+'col*=vec3(.80,.78,.76);'};LOOK.touken={...LOOK.patina,c:LOOK.patina.c+'col=mix(vec3(dot(col,vec3(.33))),col,.55)*vec3(.34,.40,.45);'};
LOOK.akarui={...LOOK.sandstone,c:LOOK.sandstone.c.replace('so*.80','so*.42').replace('gr*.80','gr*.16')+'col*=vec3(1.38,1.24,1.03);'};LOOK.hai={...LOOK.sandstone,c:LOOK.sandstone.c.replace('so*.80','so*.66').replace('gr*.80','gr*.34')+'col*=vec3(1.0,.89,.74);'};LOOK.kuro={...LOOK.mathastone,c:LOOK.mathastone.c+'col*=vec3(1.20,1.09,.95);'};
export function material(k,more){const L=LOOK[k],m=new THREE.MeshStandardMaterial({roughness:L.r,metalness:L.m,shadowSide:THREE.DoubleSide});
 m.onBeforeCompile=s=>{s.uniforms.plain=plain;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 ac;varying float vA,vC;varying vec3 vP,vO;').replace('#include <begin_vertex>','#include <begin_vertex>\nvA=ac.x;vC=ac.y*2.-1.;vP=position;vO=normal;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float vA,vC;varying vec3 vP,vO;uniform float plain;'+NOISE)
  .replace('#include <color_fragment>',`vec3 col=diffuseColor.rgb;float rg=${L.r.toFixed(3)},mt=${L.m.toFixed(3)};{${L.c}}
   if(plain>.5){col=vec3(.40,.39,.37);rg=.8;mt=0.;}diffuseColor.rgb=col;float AO=mix(.10,1.,pow(clamp(vA*1.12,0.,1.),1.25));`)
  .replace('#include <roughnessmap_fragment>','float roughnessFactor=rg;').replace('#include <metalnessmap_fragment>','float metalnessFactor=mt;')
  .replace('#include <normal_fragment_maps>',`{float fw=length(fwidth(vP));float k=${L.bump.toFixed(5)}*(1.-smoothstep(.0012,.0045,fw))*(1.-plain);if(k>0.){float e=.0016,f=${L.f.toFixed(1)};float b=fb(vP*f);vec3 g=vec3(fb((vP+vec3(e,0,0))*f)-b,fb((vP+vec3(0,e,0))*f)-b,fb((vP+vec3(0,0,e))*f)-b)/e;normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*k);}}`)
  .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=AO;reflectedLight.indirectSpecular*=AO*AO;reflectedLight.directDiffuse*=mix(.55,1.,AO);reflectedLight.directSpecular*=AO;');};
 const f=m.onBeforeCompile;m.onBeforeCompile=s=>{f(s);more(s);};m.customProgramCacheKey=()=>"ishi-"+k;return m;}
