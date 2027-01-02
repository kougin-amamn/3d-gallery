import * as THREE from 'three';
import {OrbitControls} from './vendor/three/addons/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/three/addons/loaders/GLTFLoader.js';
export class PlantViewer{
 constructor(container){this.container=container;this.renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.16;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.shadowMap.autoUpdate=false;container.append(this.renderer.domElement);this.renderer.domElement.tabIndex=0;this.renderer.domElement.setAttribute('aria-label','植物3Dモデル。ドラッグまたは十字キーで回転。');
 this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0xdce5d7);this.scene.fog=new THREE.Fog(0xdce5d7,38,90);this.camera=new THREE.PerspectiveCamera(42,1,.003,200);this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.enableDamping=true;this.controls.dampingFactor=.12;this.controls.minDistance=.035;this.controls.maxDistance=75;this.controls.maxPolarAngle=Math.PI*.495;this.controls.autoRotateSpeed=.65;this.controls.addEventListener('change',()=>this.invalidate());
 this.scene.add(new THREE.HemisphereLight(0xf1f7e9,0x8a997e,2.1));this.sun=new THREE.DirectionalLight(0xffefd9,2.8);this.sun.position.set(-6,14,10);this.sun.shadow.mapSize.set(1024,1024);Object.assign(this.sun.shadow.camera,{left:-8,right:8,top:9,bottom:-9,near:.5,far:35});this.sun.shadow.bias=-.0002;this.sun.shadow.normalBias=.025;this.scene.add(this.sun);const rim=new THREE.DirectionalLight(0xe9f1ff,1.7);rim.position.set(6,10,-8);this.scene.add(rim);const fill=new THREE.DirectionalLight(0xffffff,.6);fill.position.set(8,4,7);this.scene.add(fill);
 this.floor=new THREE.Mesh(new THREE.PlaneGeometry(160,160),new THREE.MeshStandardMaterial({color:0xc4d0bd,roughness:1}));this.floor.rotation.x=-Math.PI/2;this.floor.position.y=-.009;this.floor.receiveShadow=true;this.scene.add(this.floor);
 const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,2,64,64,64);g.addColorStop(0,'rgba(36,57,34,.4)');g.addColorStop(1,'rgba(36,57,34,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);this.contact=new THREE.Mesh(new THREE.PlaneGeometry(5,5),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));this.contact.rotation.x=-Math.PI/2;this.contact.position.y=.005;this.scene.add(this.contact);
 window.__botanica=this;this.loader=new GLTFLoader();this.tuning=fetch('./data/tuning.json').then(r=>r.json()).catch(()=>({}));this.tuning.then(t=>this.tuned=t);this.dirty=true;this.frames=0;this.raf=0;this.model=null;this.type='cherry';this.controls.target.set(0,3,0);this.camera.position.set(10,6,16);
 this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(container);this.renderer.domElement.addEventListener('keydown',e=>this.key(e));this.renderer.domElement.addEventListener('pointerdown',()=>this.renderer.domElement.focus({preventScroll:true}));this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.raf&&cancelAnimationFrame(this.raf);this.raf=0;document.getElementById('stageHint').textContent='GPU描画が停止しました。ページを再読み込みしてください。'});this.loop=this.loop.bind(this);this.resize()}
 parse(b){return new Promise((resolve,reject)=>this.loader.parse(b,'',g=>resolve(g.scene),reject))}
 dispose(g){const geo=new Set(),mats=new Set(),tex=new Set();g.traverse(o=>{if(o.isMesh){geo.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){mats.add(m);for(const v of Object.values(m))if(v?.isTexture)tex.add(v)}}});for(const g of geo)g.dispose();for(const t of tex)t.dispose();for(const m of mats)m.dispose()}
 // 季節: 素材の extras.seasons(線形の色)に切り替える
 setSeason(name){this.model?.traverse(o=>{if(!o.isMesh)return;for(const m of [o.material].flat()){const c=m.userData?.seasons?.[name];if(c)m.color.setRGB(c[0],c[1],c[2],THREE.LinearSRGBColorSpace)}});this.invalidate()}
 clear(){if(this.model){this.scene.remove(this.model);this.dispose(this.model);this.model=null}this.controls.autoRotate=false;this.invalidate()}
 setModel(g,type){this.clear();this.model=g;this.type=type;if(this.tuned)tune(g,type,this.tuned[type]);else this.tuning.then(t=>{if(this.model===g){tune(g,type,t[type]);this.focus(this.part??'whole',type);this.invalidate()}});this.scene.add(g);this.floor.visible=this.contact.visible=type!=='flower'&&!type.endsWith('-leaf');this.invalidate()}
 resize(){const w=this.container.clientWidth,h=this.container.clientHeight;if(w<2||h<2)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.invalidate()}
 focus(part,species){if(!this.model)return;this.part=part;const flower=this.type==='flower'||this.type.endsWith('-leaf'),bark=part==='bark'&&!flower;this.controls.autoRotate=false;document.getElementById('spin')?.setAttribute('aria-pressed','false');this.renderer.shadowMap.enabled=bark;this.sun.castShadow=bark;this.renderer.shadowMap.needsUpdate=true;this.floor.material.needsUpdate=true;this.contact.visible=!flower&&!bark;
 this.model.traverse(o=>{if(!o.isMesh)return;const foliage=species!=='palm'?(o.isInstancedMesh||(o.userData.hideInBark??false)):/^(04|05|06)/.test(o.name);o.visible=!(bark&&foliage);o.castShadow=bark&&!foliage;o.receiveShadow=bark;for(const m of Array.isArray(o.material)?o.material:[o.material])m.needsUpdate=true});
 const fit=Math.max(1,.95/this.camera.aspect);let target,offset;
 if(flower&&this.type!=='flower'){target=[0,.05,0];offset=[.17*fit,.16,.28*fit];this.controls.minDistance=.05}
 else if(flower){target=[0,.018,0];offset=[.105*fit,.09,.16*fit];this.controls.minDistance=.035}
 else if(species==='momijibafuu'){this.controls.minDistance=.5;if(part==='crown'){target=[0,9,0];offset=[9*fit,1.5,14*fit]}else if(bark){target=[0,1.6,0];offset=[2*fit,.3,3.8*fit]}else{target=[0,7,0];offset=[15*fit,1.2,23*fit]}}
 else if(species==='kurogane'){this.controls.minDistance=.5;if(part==='crown'){target=[0,6.5,0];offset=[9*fit,2,14*fit]}else if(bark){target=[0,1.4,0];offset=[2*fit,.3,3.8*fit]}else{target=[0,5,0];offset=[13*fit,1.5,20*fit]}}
 else if(species==='toukaede'){this.controls.minDistance=.5;if(part==='crown'){target=[0,6.5,0];offset=[7*fit,1.5,11*fit]}else if(bark){target=[0,1.4,0];offset=[1.8*fit,.3,3.4*fit]}else{target=[0,5,0];offset=[11*fit,1.2,17*fit]}}
 else if(species==='iroha'){this.controls.minDistance=.4;if(part==='crown'){target=[0,4.2,0];offset=[7*fit,2,10*fit]}else if(bark){target=[0,1,0];offset=[1.5*fit,.4,2.8*fit]}else{target=[0,3.4,0];offset=[9*fit,1.5,14*fit]}}
 else if(species==='kusunoki'){this.controls.minDistance=.5;if(part==='crown'){target=[0,8,0];offset=[14*fit,3,21*fit]}else if(bark){target=[0,1.6,0];offset=[3.2*fit,.3,5.6*fit]}else{target=[0,6.5,0];offset=[19*fit,1.5,29*fit]}}
 else if(species==='keyaki'){this.controls.minDistance=.5;if(part==='crown'){target=[0,9,0];offset=[12*fit,3,18*fit]}else if(bark){target=[0,1.6,0];offset=[2.6*fit,.3,4.8*fit]}else{target=[0,7.2,0];offset=[17*fit,1.5,26*fit]}}
 else if(species==='hinoki'){this.controls.minDistance=.5;if(part==='crown'){target=[0,11,0];offset=[10*fit,1.5,15*fit]}else if(bark){target=[0,1.6,0];offset=[2.2*fit,.3,4.2*fit]}else{target=[0,8.6,0];offset=[18*fit,1.2,28*fit]}}
 else if(species==='sugi'){this.controls.minDistance=.5;if(part==='crown'){target=[0,12,0];offset=[9*fit,1.5,14*fit]}else if(bark){target=[0,1.8,0];offset=[2.2*fit,.3,4.2*fit]}else{target=[0,10,0];offset=[16*fit,1.5,25*fit]}}
 else if(species==='ginkgo'){this.controls.minDistance=.5;if(part==='crown'){target=[0,7.2,0];offset=[6.5*fit,1.2,9.5*fit]}else if(bark){target=[0,1.8,0];offset=[2.4*fit,.3,4.6*fit]}else{target=[0,5.6,0];offset=[11*fit,2.2,17*fit]}}
 else if(species==='palm'){this.controls.minDistance=.65;if(part==='crown'){target=[.15,7.25,0];offset=[7.2*fit,2.2,10.8*fit]}else if(bark){target=[.12,2.7,0];offset=[3.1*fit,.9,6.6*fit]}else{target=[.15,5.0,0];offset=[13*fit,4.5,18*fit]}}
 else{this.controls.minDistance=.55;if(part==='crown'){target=[0,5,0];offset=[9*fit,2.5,14*fit]}else if(bark){target=[0,1.2,0];offset=[2.6*fit,.4,4.6*fit]}else{target=[0,3.8,0];offset=[13*fit,2.5,20*fit]}}
 this.controls.target.set(...target);this.camera.position.copy(this.controls.target).add(new THREE.Vector3(...offset));this.controls.update();this.invalidate()}
 zoom(f){const v=this.camera.position.clone().sub(this.controls.target);v.setLength(THREE.MathUtils.clamp(v.length()*f,this.controls.minDistance,this.controls.maxDistance));this.camera.position.copy(this.controls.target).add(v);this.controls.update();this.invalidate()}
 spin(){this.controls.autoRotate=!this.controls.autoRotate;this.invalidate();return this.controls.autoRotate}
 key(e){if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','=','_'].includes(e.key))return;e.preventDefault();if(['+','=','-','_'].includes(e.key)){this.zoom(e.key==='+'||e.key==='='?.88:1.14);return}const s=new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));if(e.key==='ArrowLeft')s.theta-=.12;if(e.key==='ArrowRight')s.theta+=.12;if(e.key==='ArrowUp')s.phi-=.09;if(e.key==='ArrowDown')s.phi+=.09;s.phi=THREE.MathUtils.clamp(s.phi,.02,Math.PI*.495);this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(s));this.controls.update();this.invalidate()}
 invalidate(){this.dirty=true;this.frames=18;if(!this.raf)this.raf=requestAnimationFrame(this.loop)}
 render(){if(this.container.clientWidth>0&&this.container.clientHeight>0){this.renderer.render(this.scene,this.camera);this.dirty=false}}
 loop(){this.raf=0;const moving=this.controls.update();if(this.dirty||moving||this.frames>0||this.controls.autoRotate){this.render();this.frames=Math.max(0,this.frames-1)}if(moving||this.frames>0||this.controls.autoRotate){if(!this.raf)this.raf=requestAnimationFrame(this.loop)}}
}

// ---- 写真と見比べた調整(data/tuning.json)。元のGLBは変えず、読み込んだあとにかける ----
function tint(o,c){for(const m of Array.isArray(o.material)?o.material:[o.material]){m.color.multiply(new THREE.Color(...c));m.needsUpdate=true}}
function tune(g,type,t){
 if(!t||g.userData.tuned)return;g.userData.tuned=true;
 const meshes=[];g.traverse(o=>{if(o.isMesh)meshes.push(o)});
 for(const o of meshes){
  const mat=(Array.isArray(o.material)?o.material[0]:o.material)?.name||'';
  if(type==='cherry'){
   if(/bark/i.test(mat)&&t.barkColor)tint(o,t.barkColor);                 // 写真の幹は暗い灰褐色。元は明るい灰緑
   if(/bark/i.test(mat)&&t.scan)scan(o,t.scan);                         // 実物をスキャンした樹皮(Poly Haven, CC0)
   else if(/bark/i.test(mat)&&t.barkDetail)barkDetail(o,t.barkDetail);  // 皮目・縦の割れ・地衣類を形(凹凸)と色で足す
   else if(/branch/i.test(mat)&&t.branchColor)tint(o,t.branchColor);
   if(t.hideInBark?.includes(o.name))o.userData.hideInBark=true;         // 幹を見るときに手前をふさぐ細枝
   if(o.isInstancedMesh&&t.flowerCluster)cluster(o,t.flowerCluster);       // 花は3〜5輪の房。元は1輪ずつで樹冠がすける
  }else if(type==='ginkgo'||type==='sugi'||type==='hinoki'||type==='keyaki'||type==='kusunoki'||type==='toukaede'||type==='iroha'||type==='momijibafuu'||type==='kurogane'){
   if(/^Trunk/.test(o.name)&&t.scan)scan(o,t.scan);
  }else if(type==='flower'){
   if(/pedicel/i.test(mat)&&t.pedicelColor)tint(o,t.pedicelColor);      // 写真の花柄・がく筒は赤みのある緑〜赤褐色。元は明るい緑
  }else if(type==='palm'){
   if(/trunk/i.test(o.name)&&t.trunk&&!g.userData.trunkSwap){g.userData.trunkSwap=true;swapTrunk(g,o,t.trunk)}
   if(/^05/.test(o.name)&&t.leafColor){tint(o,t.leafColor);for(const m of [o.material].flat())m.roughness=t.leafRoughness??m.roughness}  // 写真は灰みのオリーブ緑
   if(/^04/.test(o.name)&&t.rachisColor)tint(o,t.rachisColor);
   if(/^0[45]/.test(o.name)&&t.dry)dry(o,t.dry);
  }
 }
}
// 各花のまわりに copies 輪を足して房にする(同じ向きの近くに、少し回して置く)
function cluster(o,{copies,spread,scale,seed,all=1}){
 let a=seed>>>0;const rnd=()=>((a=(a*1664525+1013904223)>>>0)/4294967296);
 const n=o.count,total=n*(1+copies),next=new THREE.InstancedMesh(o.geometry,o.material,total);
 const m=new THREE.Matrix4(),e=new THREE.Matrix4(),q=new THREE.Quaternion(),p=new THREE.Vector3(),s=new THREE.Vector3(),eu=new THREE.Euler();
 for(let i=0;i<n;i++){o.getMatrixAt(i,m);m.decompose(p,q,s);s.multiplyScalar(all);next.setMatrixAt(i*(1+copies),e.compose(p,q,s));m.compose(p,q,s);
  for(let k=1;k<=copies;k++){m.decompose(p,q,s);p.x+=(rnd()-.5)*2*spread;p.y+=(rnd()-.5)*2*spread*.6;p.z+=(rnd()-.5)*2*spread;
   eu.set((rnd()-.5)*1.2,rnd()*6.283,(rnd()-.5)*1.2);q.multiply(new THREE.Quaternion().setFromEuler(eu));s.multiplyScalar(scale[0]+rnd()*(scale[1]-scale[0]));
   next.setMatrixAt(i*(1+copies)+k,e.compose(p,q,s))}}
 next.name=o.name;next.position.copy(o.position);next.quaternion.copy(o.quaternion);next.scale.copy(o.scale);next.castShadow=o.castShadow;next.receiveShadow=o.receiveShadow;
 next.instanceMatrix.needsUpdate=true;next.computeBoundingSphere();o.parent.add(next);o.parent.remove(o);
}

// 下の古い葉ほど枯れ色にする(写真では幹の上に茶色の枯れ葉が垂れる)。高さ y[0]〜y[1] m で元の色から color へ
function dry(o,{y,color}){for(const m of [o.material].flat()){m.onBeforeCompile=(sh)=>{
 sh.uniforms.uDry={value:new THREE.Color(...color)};sh.uniforms.uDryY={value:new THREE.Vector2(...y)};
 sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying float vDryH;').replace('#include <project_vertex>','#include <project_vertex>\nvDryH=(modelMatrix*vec4(transformed,1.0)).y;');
 sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vDryH;uniform vec3 uDry;uniform vec2 uDryY;').replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(uDry,diffuseColor.rgb,smoothstep(uDryY.x,uDryY.y,vDryH));');
};m.customProgramCacheKey=()=>'dry'+y.join();m.needsUpdate=true}}

// 元の幹を、make_plant.py で作った幹(葉痕のひし形を形で刻み、画像を使わない)に差し替える
function swapTrunk(g,old,{url,rootScale=1,scan:S}){const loader=new GLTFLoader();const lvl=(window.__botanicaQuality||'low');
 loader.load(url.replace('{q}',lvl),(gl)=>{gl.scene.traverse(o=>{if(o.isMesh){o.castShadow=old.castShadow;o.receiveShadow=old.receiveShadow;if(S)scan(o,S)}});
  old.parent.add(gl.scene);old.parent.remove(old);old.geometry.dispose();
  g.traverse(o=>{if(o.isMesh&&/^03/.test(o.name))o.scale.set(rootScale,1,rootScale)});   // 根元の繊維を細い幹に合わせる
  window.__botanica?.invalidate()})}

// ソメイヨシノの樹皮の作り込み。元の写真テクスチャの上に、UV(u=周り、v=長さ。約 2.5/m)で
//  ・横に長い皮目(赤褐色、少し盛り上がる)
//  ・古い幹の縦の割れ(地面に近いほど深い)
//  ・白っぽい地衣類のまだら
// を色と凹凸(法線の傾き)で加える。画像は増やさない
function barkDetail(o,P){for(const m of [o.material].flat()){m.onBeforeCompile=(sh)=>{
 sh.uniforms.uBD={value:new THREE.Vector4(P.lenticel,P.crack,P.lichen,P.bump)};sh.uniforms.uBase={value:new THREE.Color(...P.base)};
 sh.uniforms.uLen={value:new THREE.Color(...P.lenticelColor)};sh.uniforms.uLic={value:new THREE.Color(...P.lichenColor)};sh.uniforms.uCrackY={value:new THREE.Vector2(...P.crackY)};
 sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying float vBY;').replace('#include <project_vertex>','#include <project_vertex>\nvBY=(modelMatrix*vec4(transformed,1.0)).y;');
 sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
varying float vBY;uniform vec4 uBD;uniform vec3 uBase,uLen,uLic;uniform vec2 uCrackY;
float bh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float bn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bh(i),bh(i+vec2(1,0)),f.x),mix(bh(i+vec2(0,1)),bh(i+vec2(1,1)),f.x),f.y);}
float bf(vec2 p){return .5*bn(p)+.25*bn(p*2.03)+.125*bn(p*4.01)+.0625*bn(p*8.1);}
vec3 barkLayers(vec2 uv,float y,out float hgt){
 vec2 q=vec2(uv.x*9.,uv.y*20.);vec2 c=floor(q),f=fract(q)-.5;float r=bh(c);
 vec2 jt=(vec2(bh(c+7.),bh(c+3.))-.5)*vec2(.5,.6);float sz=.6+.8*bh(c+5.);float len=smoothstep(.32*sz,.08*sz,length(vec2((f.x+jt.x)*.9,(f.y+jt.y)*3.6)))*step(.55,r);   // 横長の皮目(大きさと位置をばらす)
 float n=bf(vec2(uv.x*3.,uv.y*.9));float k=abs(fract(uv.x*2.6+n*2.2)-.5);
 float deep=smoothstep(uCrackY.x,uCrackY.y,y);float cr=(1.-smoothstep(.0,.03+.05*bn(uv*5.),k))*deep*smoothstep(.4,.55,bf(vec2(uv.x*2.,uv.y*.5)));  // 縦の割れ
 float lic=smoothstep(.56,.72,bf(uv*vec2(2.6,1.7)+11.))*(.6+.4*bn(uv*30.));                                    // 地衣類
 hgt=-cr*1.2-len*.05+lic*.25+.1*bf(uv*vec2(5.,12.));
 return vec3(len*uBD.x,cr*uBD.y,lic*uBD.z);}
vec3 bPerturb(vec3 surf_pos,vec3 surf_norm,vec2 dHdxy,float fd){vec3 vSigmaX=dFdx(surf_pos);vec3 vSigmaY=dFdy(surf_pos);vec3 vN=surf_norm;vec3 R1=cross(vSigmaY,vN);vec3 R2=cross(vN,vSigmaX);float fDet=dot(vSigmaX,R1)*fd;vec3 vGrad=sign(fDet)*(dHdxy.x*R1+dHdxy.y*R2);return normalize(abs(fDet)*surf_norm-vGrad);}`)
 .replace('#include <map_fragment>',`#include <map_fragment>
 float bH;vec3 L=barkLayers(vMapUv,vBY,bH);
 diffuseColor.rgb=mix(diffuseColor.rgb,uBase,.35);
 diffuseColor.rgb*=1.-.75*L.y;
 diffuseColor.rgb=mix(diffuseColor.rgb,uLen,L.x*.7);
 diffuseColor.rgb=mix(diffuseColor.rgb,uLic,L.z*.55);`)
 .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 {float h0;barkLayers(vMapUv,vBY,h0);normal=bPerturb(-vViewPosition,normal,vec2(dFdx(h0),dFdy(h0))*uBD.w,faceDirection);}`);
};m.customProgramCacheKey=()=>'bark-detail';m.needsUpdate=true}}

// 実物をスキャンした樹皮の画像(色・法線・粗さ)を貼る。S.id のフォルダ(textures/<id>/)の 2K JPG。
// S.repeat は UV 1 あたりの繰り返し。生成した幹の UV は m 単位なので 1/(画像の実寸 m)。
// S.vertexMix: 頂点色(溝の暗さ)をどれだけ残すか。0 で画像だけ
const TEX=new THREE.TextureLoader(),texCache=new Map();
function tex(url,srgb,rep,mirror){const k=url+rep+mirror;if(!texCache.has(k)){const t=TEX.load(url,()=>window.__botanica?.invalidate());t.wrapS=mirror?THREE.MirroredRepeatWrapping:THREE.RepeatWrapping;t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep[0],rep[1]);t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;texCache.set(k,t)}return texCache.get(k)}
function scan(o,S){const b=`./textures/${S.id}/${S.id}_`,r=S.repeat;for(const m of [o.material].flat()){
 const mr=S.mirrorS;m.map=tex(b+'diff_2k.jpg',true,r,mr);m.normalMap=tex(b+'nor_gl_2k.jpg',false,r,mr);m.normalScale.set(S.normal??1,S.normal??1);
 m.roughnessMap=tex(b+'rough_2k.jpg',false,r,mr);m.roughness=1;m.metalnessMap=null;m.metalness=0;m.aoMap=null;
 if(S.tint)m.color.setRGB(...S.tint);else m.color.set(0xffffff);
 if(m.vertexColors&&S.vertexMix!==undefined&&!o.geometry.userData.softened){const a=o.geometry.getAttribute('color');if(a){o.geometry.userData.softened=true;let mx=1e-3;for(let i=0;i<a.array.length;i++)mx=Math.max(mx,a.array[i]);
  for(let i=0;i<a.array.length;i++)a.array[i]=1+(a.array[i]/mx-1)*S.vertexMix;a.needsUpdate=true}}   // 溝の暗さだけ残し、色は画像にまかせる
 m.needsUpdate=true}}
