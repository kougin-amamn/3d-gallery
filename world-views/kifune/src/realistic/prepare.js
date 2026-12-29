import * as THREE from 'three';
import {noiseTexture} from '../materials.js';
export function prepareNoise(){
  return new Promise(resolve=>{
    let w,t,done=false;
    const finish=(tex)=>{if(done)return;done=true;clearTimeout(t);w?.terminate();resolve(tex);};
    const fallback=()=>finish(noiseTexture());
    try{
      w=new Worker(new URL('./prepare-worker.js',import.meta.url),{type:'module'});
      w.onmessage=e=>{const {n,out}=e.data;if(n!==64||out.length!==n*n*n){fallback();return;}
        const tex=new THREE.Data3DTexture(out,n,n,n);tex.format=THREE.RedFormat;tex.wrapS=tex.wrapT=tex.wrapR=THREE.RepeatWrapping;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=true;tex.unpackAlignment=1;tex.needsUpdate=true;finish(tex);
      };w.onerror=fallback;t=setTimeout(fallback,10000);w.postMessage(null);
    }catch{fallback();}
  });
}
