import * as THREE from 'three';
import {makeMaterial} from '../materials.js';
import {NEAR_GLSL} from './shadow.js';
const kinds=['bark','wood','stone','moss','leaf-maple','leaf-broad','leaf-needle','leaf-fern'];
const path='assets/realistic/';
const loader=new THREE.TextureLoader();
export function surfaceLibrary(renderer,invalidate){
  const dummy=new THREE.DataTexture(new Uint8Array([128,180,255,255]),1,1);dummy.needsUpdate=true;
  const maps=Object.fromEntries(kinds.map(k=>[k,{value:dummy}]));
  const uniforms={surfaceOn:{value:1},surfaceSun:{value:new THREE.Vector3()},surfaceSunColor:{value:new THREE.Color()}};
  const compressed=renderer.extensions.has('WEBGL_compressed_texture_etc');
  async function get(k){
    let t;
    if(compressed)try{
      const r=await fetch(path+k+'.etc2');if(!r.ok)throw Error(r.status);
      const b=await r.arrayBuffer(),v=new DataView(b);if(v.getUint32(0)!==0x45544332)throw Error('ETC2 header');
      const w=v.getUint32(4,true),h=v.getUint32(8,true),n=v.getUint32(12,true);if(w!==512||h!==512||n!==10)throw Error('ETC2 dimensions');
      const mips=[];let o=16;
      for(let i=0;i<n;i++){const x=Math.max(1,w>>i),y=Math.max(1,h>>i),len=Math.ceil(x/4)*Math.ceil(y/4)*8;mips.push({width:x,height:y,data:new Uint8Array(b,o,len)});o+=len;}
      if(o!==b.byteLength)throw Error('ETC2 length');
      t=new THREE.CompressedTexture(mips,w,h,THREE.RGB_ETC2_Format,THREE.UnsignedByteType);
    }catch(e){console.warn(k,e);}
    if(!t)t=await loader.loadAsync(path+k+'.webp');
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.NoColorSpace;t.needsUpdate=true;maps[k].value=t;invalidate();return !!t.isCompressedTexture;
  }
  return {maps,uniforms,load:()=>Promise.allSettled(kinds.map(get)),setSun(t){uniforms.surfaceSun.value.set(...t.sun).normalize();uniforms.surfaceSunColor.value.set(t.sunColor).multiplyScalar(t.sunPower);}};
}
function type(d){if(d.kind==='leafm')return /楓|紅葉/.test(d.name)?'leaf-maple':/杉|針/.test(d.name)?'leaf-needle':/しだ|シダ|^草$/.test(d.name)?'leaf-fern':'leaf-broad';if(/樹皮|幹|杉皮/.test(d.name))return 'bark';if(d.kind==='wood')return 'wood';return /地面|土|苔/.test(d.name)?'moss':'stone';}
export function surfaceMaterial(d,bake,lib,shadows){
  const m=makeMaterial(d,bake);if(bake||d.kind==='flat')return m;
  const leaf=d.kind==='leafm',k=type(d),old=m.onBeforeCompile,oldKey=m.customProgramCacheKey;
  m.onBeforeCompile=s=>{
    old(s);Object.assign(s.uniforms,lib.uniforms,shadows.uniforms,{surfaceMap:lib.maps[k]});
    if(leaf)s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 leafUV;varying vec2 vLeafUV;').replace('#include <begin_vertex>','#include <begin_vertex>\nvLeafUV=leafUV;');
    const uv=leaf?'vLeafUV':k==='wood'?'vP.yz*vec2(2.5,.22)':k==='bark'?'vW.xz*1.7+vec2(0.,vW.y*.25)':'(abs(vNw.y)>.6?vW.xz:abs(vNw.x)>.6?vW.zy:vW.xy)*1.4';
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D surfaceMap;uniform float surfaceOn;uniform vec3 surfaceSun,surfaceSunColor;'+(leaf?'varying vec2 vLeafUV;':'')+NEAR_GLSL)
      .replace('#include <alphamap_fragment>',`vec2 surfaceUV=${uv};vec3 surfaceData=texture2D(surfaceMap,surfaceUV).rgb;float surfaceWeight=surfaceOn*(1.-smoothstep(12.,44.,length(cameraPosition-vW)));diffuseColor.rgb*=mix(1.,.70+.56*surfaceData.r,surfaceWeight);
#include <alphamap_fragment>`)
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
float localS=localShadow(vW,inverseTransformDirection(normal,viewMatrix));reflectedLight.directDiffuse*=localS;reflectedLight.indirectDiffuse*=mix(1.,.63+.37*surfaceData.b,surfaceWeight);
${leaf?'reflectedLight.directDiffuse+=diffuseColor.rgb*surfaceSunColor*max(0.,-dot(inverseTransformDirection(normal,viewMatrix),surfaceSun))*.12*surfaceWeight*localS;':''}`);
    if(leaf)s.fragmentShader=s.fragmentShader.replace('normal=normalize(normal*.45+(viewMatrix*vec4(0.,1.,0.,0.)).xyz);',`vec3 flatN=normal;vec3 ux=dFdx(-vViewPosition),uy=dFdy(-vViewPosition);vec3 tangent=normalize(ux*dFdy(vLeafUV.y)-uy*dFdx(vLeafUV.y)+vec3(1e-8));normal=normalize(mix(flatN,flatN+tangent*(vLeafUV.x-.5)*.55,surfaceWeight)*.7+(viewMatrix*vec4(0.,1.,0.,0.)).xyz*.3);`);
    if(!leaf)s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,clamp(surfaceData.g,.18,.98),surfaceWeight*.45);')
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec3 sdX=dFdx(-vViewPosition),sdY=dFdy(-vViewPosition);vec3 sr1=cross(sdY,normal),sr2=cross(normal,sdX);float sdet=dot(sdX,sr1);vec3 sgrad=sign(sdet)*(dFdx(surfaceData.r)*sr1+dFdy(surfaceData.r)*sr2);normal=normalize(max(abs(sdet),1e-8)*normal-sgrad*${k==='wood'?'.012':'.025'}*surfaceWeight);`);
  };m.customProgramCacheKey=()=>oldKey()+'|surface|'+k;return m;
}
export function leafUV(geo,q){
  const a=geo.attributes.position,uv=new Float32Array(a.count*2);
  const c=new THREE.Vector3(),p=new THREE.Vector3(),u=new THREE.Vector3(),v=new THREE.Vector3(),n=new THREE.Vector3(),d=new THREE.Vector3();
  for(let i=0;i<a.count;i+=q){
    c.set(0,0,0);for(let j=0;j<q;j++)c.add(p.fromBufferAttribute(a,i+j));c.multiplyScalar(1/q);u.set(0,0,0);n.set(0,0,0);
    for(let j=0;j<q;j++){p.fromBufferAttribute(a,i+j).sub(c);if(p.lengthSq()>u.lengthSq())u.copy(p);d.fromBufferAttribute(a,i+(j+1)%q).sub(c);n.add(v.crossVectors(p,d));}
    u.normalize();n.normalize();v.crossVectors(n,u).normalize();let ux=0,vy=0;
    for(let j=0;j<q;j++){p.fromBufferAttribute(a,i+j).sub(c);ux=Math.max(ux,Math.abs(p.dot(u)));vy=Math.max(vy,Math.abs(p.dot(v)));}
    for(let j=0;j<q;j++){p.fromBufferAttribute(a,i+j).sub(c);uv[(i+j)*2]=.5+.5*p.dot(v)/Math.max(vy,1e-9);uv[(i+j)*2+1]=.5+.5*p.dot(u)/Math.max(ux,1e-9);}
  }
  geo.setAttribute('leafUV',new THREE.BufferAttribute(uv,2));
}
export async function loadAtlas(){
  const [color,meta]=await Promise.all([loader.loadAsync(path+'trees-color.webp'),fetch(path+'trees.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json();})]);
  const normal=new THREE.DataTexture(new Uint8Array([128,128,255,128]),1,1);normal.needsUpdate=true;
  color.colorSpace=THREE.SRGBColorSpace;color.generateMipmaps=false;color.minFilter=THREE.LinearFilter;color.magFilter=THREE.LinearFilter;color.needsUpdate=true;
  return {color,normal,meta,async loadNormal(){const t=await loader.loadAsync(path+'trees-normal.webp');t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t;}};
}
