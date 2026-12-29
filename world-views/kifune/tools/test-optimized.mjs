// Node 22.15+; CPU-only geometry workload comparison, NOT FPS.
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const vendor=new URL('../vendor/three/',import.meta.url);
registerHooks({resolve(specifier,context,next){
  if(specifier==='three')return next(new URL('three.module.min.js',vendor).href,context);
  if(specifier.startsWith('three/addons/'))return next(new URL(specifier.slice(6),vendor).href,context);
  return next(specifier,context);
}});
const THREE=await import('three');
const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
const {MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js');
const {makePlants:legacy}=await import('../src/plants.js');
const {makePlants:improved,BUDGET}=await import('../src/optimized/plants.js');
const {tilePebbles}=await import('../src/optimized/pebbles.js');
const {adapt,pixels,treeLOD,percentile}=await import('../src/optimized/policy.js');
let policy={res:2,lod:2,bad:0,good:0};
for(let i=0;i<8;i++)policy=adapt(policy,80,30);
assert(policy.res<2||policy.lod<2);
for(let i=0;i<32;i++)policy=adapt(policy,12,30);
assert.equal(policy.res,3);assert.equal(policy.lod,3);
assert.equal(pixels(2,1,200),Infinity);assert.equal(treeLOD(280,2,0),0);assert.equal(percentile([4,1,3,2],.95),4);
globalThis.ProgressEvent ??= class ProgressEvent {constructor(type,o){this.type=type;Object.assign(this,o);}};
const dir=new URL('../',import.meta.url);
const read=p=>JSON.parse(fs.readFileSync(new URL(p,dir),'utf8'));
const P=read('data/plants.json'),V=read('data/views.json');
const b=fs.readFileSync(new URL('models/plants.glb',dir));
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const {scene:model}=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
const material=(name)=>{const m=new THREE.MeshBasicMaterial();m.name=name;return m;};
model.traverse(o=>{if(!o.isMesh)return;const q=o.geometry.userData.fan;if(q){const a=[],n=o.geometry.attributes.position.count/q;for(let i=0;i<n;i++)for(let j=1;j<q-1;j++)a.push(i*q,i*q+j,i*q+j+1);o.geometry.setIndex(a);}o.material=material(o.material.name);});
const renderer={domElement:{clientHeight:768},autoClear:true,shadowMap:{autoUpdate:false},getClearColor:c=>c.set('#000'),getClearAlpha:()=>1,getRenderTarget:()=>null,setRenderTarget(){},setClearColor(){},clear(){},render(){}};
const make=f=>f(new THREE.Scene(),renderer,model,P,material,new Map(),{});
const a=make(legacy),c=make(improved);
const count=api=>api.S.reduce((total,s)=>total+s.lod.reduce((n,l)=>n+l.reduce((z,{im})=>z+im.count*(im.geometry.index?.count||im.geometry.attributes.position.count)/3,0),0),0)+api.board.geometry.instanceCount*2;
let rows=[];
for(const v of V){
 const camera=new THREE.PerspectiveCamera(v.fov,1366/768,.15,600);camera.position.set(...v.eye);camera.lookAt(...v.look);camera.updateMatrixWorld(true);
 a.update(camera,.85,true);c.update(camera,2,true);
 const old=count(a),next=count(c);assert(next<=BUDGET[2]+P.filter(p=>p.kind==='木').reduce((n,p)=>n+p.at.length*2,0));
 assert.equal(c.budget.triangles,next);
 rows.push({view:v.name,old,next,reduction:Math.round((1-next/old)*100),oldShown:a.shown,newShown:c.shown,grassDropped:c.budget.grassDropped});
}
console.table(rows.map(({oldShown,newShown,...r})=>({...r,oldShown:oldShown.join('/'),newShown:newShown.join('/')})));
if(process.argv.includes('--json'))console.log(JSON.stringify(rows,null,2));
assert(rows.slice(0,6).every(r=>r.next<r.old));assert.equal(rows[6].next,rows[6].old);assert(rows.every(r=>r.grassDropped===0));
// Pebble fixture: 4 instances, two tiles. Preserve transformations and geometry.
const root=new THREE.Group(), m=new THREE.InstancedMesh(new THREE.BoxGeometry(.1,.1,.1),new THREE.MeshBasicMaterial(),4);
m.name='小石_test';for(let i=0;i<4;i++)m.setMatrixAt(i,new THREE.Matrix4().makeTranslation(i<2?i:40+i,0,0));root.add(m);
const pb=tilePebbles(root);assert.equal(pb.originalCount,4);assert.equal(pb.tiles.reduce((n,o)=>n+o.count,0),4);
const cam=new THREE.PerspectiveCamera();cam.position.set(0,0,0);pb.update(cam,0);assert(pb.tiles.some(t=>t.visible));assert(pb.tiles.some(t=>!t.visible));
console.log('actual GLB LOD geometry count + pebble fixture: passed');
