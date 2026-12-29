// Offline triangle export. Run from repository with Node 22.15+.
import { registerHooks } from 'node:module';
import fs from 'node:fs';
const root=new URL('../',import.meta.url); // optional absolute root argument
const args=process.argv.slice(2),dir=args[0]?new URL('file://'+args[0].replace(/\/$/,'')+'/'):root,output=args[1]||'atlas-input';
const vendor=new URL('vendor/three/',dir);
registerHooks({resolve(s,c,next){if(s==='three')return next(new URL('three.module.min.js',vendor).href,c);if(s.startsWith('three/addons/'))return next(new URL(s.slice(6),vendor).href,c);return next(s,c);}});
const THREE=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js');
globalThis.ProgressEvent??=class{constructor(t,p){Object.assign(this,p);}};
const b=fs.readFileSync(new URL('models/plants.glb',dir)),{scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
const defs=new Map(JSON.parse(fs.readFileSync(new URL('data/materials.json',dir))).map(d=>[d.name,d])),P=JSON.parse(fs.readFileSync(new URL('data/plants.json',dir))).filter(p=>p.kind==='木');
scene.updateMatrixWorld(true);fs.mkdirSync(output,{recursive:true});let metadata=[];
const xyz=new THREE.Vector3(),a=new THREE.Color(),c=new THREE.Color();
for(const [i,p] of P.entries()){
 const parts=[];scene.traverse(o=>{if(!o.isMesh)return;let n=o;while(n&&!n.name.endsWith('_近'))n=n.parent;if(n?.name===p.name+'_近')parts.push(o);});
 const box=new THREE.Box3();for(const o of parts){o.geometry.computeBoundingBox();box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}
 const center=box.getCenter(new THREE.Vector3()),radius=box.getSize(new THREE.Vector3()).length()/2;const values=[];
 for(const o of parts){const g=o.geometry,q=g.userData.fan,pos=g.attributes.position,d=defs.get(o.material.name),ids=[];if(q){for(let z=0;z<pos.count;z+=q)for(let v=1;v<q-1;v++)ids.push(z,z+v,z+v+1);}else if(g.index){for(let v of g.index.array)ids.push(v);}else{for(let v=0;v<pos.count;v++)ids.push(v);}
   a.set(d.a,THREE.SRGBColorSpace);c.set(d.b,THREE.SRGBColorSpace);const rgbA=a.clone(),rgbB=c.clone();
   for(let t=0;t<ids.length;t+=3){for(let k=0;k<3;k++){xyz.fromBufferAttribute(pos,ids[t+k]).applyMatrix4(o.matrixWorld).sub(center).divideScalar(radius);values.push(xyz.x,xyz.y,xyz.z);}
   let rnd=(Math.sin((q?Math.floor(ids[t]/q):Math.floor(t/3))*12.9898)*43758.5453)%1;rnd=rnd<0?rnd+1:rnd;const col=rgbA.clone().lerp(rgbB,.17+.66*rnd);values.push(col.r,col.g,col.b);}
 }
 const out=new Float32Array(values);fs.writeFileSync(output+'/'+i+'.bin',Buffer.from(out.buffer));metadata.push({name:p.name,triangles:values.length/12,center:center.toArray(),radius});
}
fs.writeFileSync(output+'/metadata.json',JSON.stringify(metadata,null,2));
