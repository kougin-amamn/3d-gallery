import * as THREE from 'three';
import {surfaceLibrary,surfaceMaterial} from '../realistic/surfaces.js';
const K=['bark','cedar','stone','ground','wood'],root='assets/photographic/';
function materialKind(d){
 if(d.kind==='leafm'||d.kind==='flat')return null;
 if(/樹皮_杉/.test(d.name))return 'cedar';
 if(/樹皮|幹/.test(d.name))return 'bark';
 if(/^(地面|道|砂利地|砂利)/.test(d.name))return 'ground';
 if(d.kind==='wood')return 'wood';
 if(/^(石|棟|漆喰)/.test(d.name))return 'stone';
 return null;
}
export function photoLibrary(renderer,invalidate){
 const lib=surfaceLibrary(renderer,invalidate),loader=new THREE.TextureLoader(),pixel=(rgba)=>{const t=new THREE.DataTexture(new Uint8Array(rgba),1,1);t.needsUpdate=true;return t;};
 const dummyC=pixel([128,128,128,255]),dummyN=pixel([128,128,180,255]);
 const maps=Object.fromEntries(K.map(k=>[k,{color:{value:dummyC},nra:{value:dummyN},ready:{value:0},high:false}]));
 const on={value:1},scan={color:{value:dummyC},normal:{value:dummyN},ready:{value:0}};let env=null;
 async function texture(url,srgb){const t=await loader.loadAsync(root+url);t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());t.needsUpdate=true;return t;}
 async function loadPhoto(k){const [c,n]=await Promise.all([texture(k+'-color.webp',true),texture(k+'-nra-small.webp',false)]);maps[k].color.value=c;maps[k].nra.value=n;maps[k].ready.value=1;invalidate();return k;}
 async function loadScan(){const [c,n]=await Promise.all([texture('maple-scan.webp',true),texture('maple-scan-normal.webp',false)]);c.wrapS=c.wrapT=n.wrapS=n.wrapT=THREE.ClampToEdgeWrapping;scan.color.value=c;scan.normal.value=n;scan.ready.value=1;invalidate();return 'maple-scan';}
 async function upgradePhoto(k){const map=maps[k];if(map.high||!map.ready.value)return;const t=await texture(k+'-nra.webp',false);const old=map.nra.value;map.nra.value=t;map.high=true;old.dispose();invalidate();}
 async function loadEnv(){
   const r=await fetch(root+'garden.rgbe');if(!r.ok)throw Error(r.status);const b=new Uint8Array(await r.arrayBuffer());if(b.length!==512*256*4)throw Error('HDRI size');
   const data=new Uint16Array(b.length);for(let i=0;i<b.length;i+=4){const f=b[i+3]?Math.pow(2,b[i+3]-136):0;for(let c=0;c<3;c++)data[i+c]=THREE.DataUtils.toHalfFloat(b[i+c]*f);data[i+3]=THREE.DataUtils.toHalfFloat(1);}
   const t=new THREE.DataTexture(data,512,256,THREE.RGBAFormat,THREE.HalfFloatType);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.LinearSRGBColorSpace;t.flipY=true;t.minFilter=t.magFilter=THREE.LinearFilter;t.needsUpdate=true;
   const pm=new THREE.PMREMGenerator(renderer);env=pm.fromEquirectangular(t);pm.dispose();t.dispose();invalidate();return env.texture;
 }
 return {...lib,photoMaps:maps,photoOn:on,scan,loadPhoto:()=>Promise.allSettled([...K.map(loadPhoto),loadScan()]),upgradePhoto:()=>Promise.allSettled(K.map(upgradePhoto)),loadEnv,get environment(){return env?.texture;}};
}
export function photoMaterial(d,bake,lib,shadows){
 const m=surfaceMaterial(d,bake,lib,shadows),k=materialKind(d);
 if(!bake&&d.kind==='leafm'&&/楓/.test(d.name))return mapleScan(m,lib);
 if(!k||bake)return m;
 const old=m.onBeforeCompile,key=m.customProgramCacheKey;
 const uv=k==='wood'?'vec2((vP.y+vP.z*.37)*1.15,vP.x*.32)':k==='ground'?'vW.xz*.70':(k==='bark'||k==='cedar')?'(abs(vNw.x)>abs(vNw.z)?vW.zy:vW.xy)*vec2(.85,.45)':'(abs(vNw.y)>.6?vW.xz:abs(vNw.x)>.6?vW.zy:vW.xy)*.95';
 m.onBeforeCompile=s=>{
   old(s);const map=lib.photoMaps[k];Object.assign(s.uniforms,{photoAlbedo:map.color,photoNRA:map.nra,photoReady:map.ready,photoOn:lib.photoOn});
   s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D photoAlbedo,photoNRA;uniform float photoReady,photoOn;')
     .replace('#include <alphamap_fragment>',`vec2 photoUV=${uv};vec2 photoDx=dFdx(photoUV),photoDy=dFdy(photoUV);float photoWeight=surfaceWeight*photoReady*photoOn;vec4 photoPacked=vec4(.5,.5,.75,1.);if(photoWeight>.001){
 vec3 realC=textureGrad(photoAlbedo,photoUV,photoDx,photoDy).rgb;photoPacked=textureGrad(photoNRA,photoUV,photoDx,photoDy);
 float luminance=dot(realC,vec3(.2126,.7152,.0722));
 ${k==='wood'?'diffuseColor.rgb*=mix(1.,clamp(luminance/.22,.45,1.65),photoWeight*.52);':k==='stone'?'diffuseColor.rgb*=mix(vec3(1.),clamp(realC/vec3(.22),vec3(.38),vec3(1.9)),photoWeight*.66);':'diffuseColor.rgb=mix(diffuseColor.rgb,realC,photoWeight*.65);'}
 }
 #include <alphamap_fragment>`)
     .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,photoPacked.b,photoWeight*.82);')
     .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 vec3 phQ0=dFdx(-vViewPosition),phQ1=dFdy(-vViewPosition);vec3 phQP=cross(phQ1,normal),phQQ=cross(normal,phQ0);
 vec3 phT=phQP*photoDx.x+phQQ*photoDy.x,phB=phQP*photoDx.y+phQQ*photoDy.y;
 float phInv=inversesqrt(max(max(dot(phT,phT),dot(phB,phB)),1e-12));vec2 phXY=photoPacked.rg*2.-1.;
 vec3 phN=normalize(phT*phInv*phXY.x+phB*phInv*phXY.y+normal*sqrt(max(0.04,1.-dot(phXY,phXY))));
 normal=normalize(mix(normal,phN,photoWeight*${k==='wood'?'.55':'.8'}));`)
     .replace('float localS=localShadow','reflectedLight.indirectDiffuse*=mix(1.,photoPacked.a,photoWeight*.65);\nfloat localS=localShadow');
 };m.customProgramCacheKey=()=>key()+'|photo|'+k;return m;
}

// Measured ambientCG leaf-atlas UVs fitted from the CC0 outlines distributed by
// bevy_flora. Colour is used as detail modulation (the site remains green).
function mapleScan(m,lib){
 const old=m.onBeforeCompile,key=m.customProgramCacheKey;
 m.onBeforeCompile=s=>{
   old(s);Object.assign(s.uniforms,{mapleColor:lib.scan.color,mapleNormal:lib.scan.normal,mapleReady:lib.scan.ready,photoOn:lib.photoOn});
   s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D mapleColor,mapleNormal;uniform float mapleReady,photoOn;')
    .replace('#include <alphamap_fragment>',`vec2 msP=vLeafUV*2.-1.;int msI=int(clamp(floor(vR*4.),0.,3.));vec2 msUV;
 if(msI==0)msUV=vec2(.25011+msP.x*.18543,.75+msP.y*.23437);
 else if(msI==1)msUV=vec2(.74997+msP.x*.23434,.75096+msP.y*.19627);
 else if(msI==2)msUV=vec2(.24977+msP.x*.23415,.24980+msP.y*.18144);
 else msUV=vec2(.74991+msP.x*.23427,.25+msP.y*.19727);

 vec2 msDx=dFdx(msUV),msDy=dFdy(msUV);float msW=surfaceWeight*mapleReady*photoOn;vec3 msN=vec3(.5,.5,1.);
 if(msW>.001){vec4 msC=textureGrad(mapleColor,msUV,msDx,msDy);msW*=msC.a;float msL=dot(msC.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb*=mix(1.,clamp(msL/.36,.45,1.6),msW*.75);msN=textureGrad(mapleNormal,msUV,msDx,msDy).rgb;}
 #include <alphamap_fragment>`)
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
 vec3 msQ0=dFdx(-vViewPosition),msQ1=dFdy(-vViewPosition),msQP=cross(msQ1,normal),msQQ=cross(normal,msQ0);
 vec3 msT=msQP*msDx.x+msQQ*msDy.x,msB=msQP*msDx.y+msQQ*msDy.y;
 float msInv=inversesqrt(max(max(dot(msT,msT),dot(msB,msB)),1e-12));vec3 msV=msN*2.-1.;
 normal=normalize(mix(normal,normalize((msT*msV.x+msB*msV.y)*msInv+normal*max(.1,msV.z)),msW*.55));`);
 };m.customProgramCacheKey=()=>key()+'|maple-scan';return m;
}
