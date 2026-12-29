import {registerHooks} from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url),vendor=new URL('vendor/three/',root);
registerHooks({resolve(s,c,n){if(s==='three')return n(new URL('three.module.min.js',vendor).href,c);if(s.startsWith('three/addons/'))return n(new URL(s.slice(6),vendor).href,c);return n(s,c);}});
const THREE=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js'),{makePlants}=await import('../src/realistic/plants.js'),{leafUV,surfaceMaterial}=await import('../src/realistic/surfaces.js');
globalThis.ProgressEvent??=class ProgressEvent{};
const read=p=>JSON.parse(fs.readFileSync(new URL(p,root)));
const P=read('data/plants.json'),V=read('data/views.json'),meta=read('assets/realistic/trees.json'),M=read('data/materials.json'),manifest=read('models/stream/manifest.json');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function load(name){const b=fs.readFileSync(new URL('models/'+name,root));const {scene:g}=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');const parts={};g.traverse(o=>{if(!o.isMesh)return;const q=o.geometry.userData.fan;if(q){const a=[],n=o.geometry.attributes.position.count/q;for(let i=0;i<n;i++)for(let j=1;j<q-1;j++)a.push(i*q,i*q+j,i*q+j+1);o.geometry.setIndex(a);leafUV(o.geometry,q);assert.equal(o.geometry.attributes.leafUV.count,o.geometry.attributes.position.count);}let n=o;while(n&&!/_(近|中)$/.test(n.name))n=n.parent;assert(n);parts[n.name]=(parts[n.name]||0)+(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});return {g,parts};}
const orig=await load('plants.glb'),preview=await load('stream/preview.glb');
const renderer={domElement:{clientHeight:768}},scene=new THREE.Scene(),api=makePlants(scene,renderer,preview.g,P,()=>{},new Map(),{},{meta,color:new THREE.Texture(),normal:new THREE.Texture()});
assert(api.S.filter(s=>s.kind==='木').every(s=>!s.hasNear));
const merged={...preview.parts};
for(const k of ['maple','cedar','other']){const r=await load('stream/'+manifest[k].file);for(const [n,v] of Object.entries(r.parts)){assert(!(n in merged));merged[n]=v;}api.attachNear(r.g);}
assert.deepEqual(merged,orig.parts);
assert(api.S.filter(s=>s.kind==='木').every(s=>s.hasNear));
const rows=[];for(const v of V){const c=new THREE.PerspectiveCamera(v.fov,1366/768,.15,600);c.position.set(...v.eye);c.lookAt(...v.look);api.update(c,2,true);assert.equal(api.budget.grassDropped,0);rows.push({view:v.name,triangles:api.budget.triangles,legacy:api.budget.legacyEstimate,shown:api.shown.join('/')});}
console.table(rows);
const sum=Object.values(manifest).reduce((n,x)=>n+x.bytes,0),origBytes=fs.statSync(new URL('models/plants.glb',root)).size;
console.log({origBytes,preview:manifest.preview.bytes,sum,previewReduction:1-manifest.preview.bytes/origBytes,parts:Object.keys(merged).length});
for(const d of M.filter(d=>d.kind!=='flat')){const m=surfaceMaterial({...d,fan:4},false,{uniforms:{},maps:new Proxy({},{get:()=>({value:null})})},{uniforms:{}}),sh=THREE.ShaderLib[d.kind==='leafm'?'lambert':'standard'],s={vertexShader:sh.vertexShader,fragmentShader:sh.fragmentShader,uniforms:{}};m.onBeforeCompile(s);assert(s.fragmentShader.includes('surfaceWeight'));assert(s.fragmentShader.includes('localShadow(vW'));if(d.kind==='leafm')assert(s.vertexShader.includes('attribute vec2 leafUV'));else assert(s.fragmentShader.includes('sgrad'));}
console.log('Split GLB exact triangle equivalence, attachment, LOD, UV, shader injection: passed (CPU only)');
const {noiseTexture}=await import('../src/materials.js');
let result;globalThis.self={postMessage:m=>result=m};await import('../src/realistic/prepare-worker.js');self.onmessage();
assert.equal(result.n,64);assert.deepEqual(result.out,noiseTexture().image.data);console.log('Worker noise texture: exact 262144-byte match');
for(const key of ['bark','wood','stone','moss','leaf-maple','leaf-broad','leaf-needle','leaf-fern']){
 const b=fs.readFileSync(new URL('assets/realistic/'+key+'.etc2',root));assert.equal(b.toString('ascii',0,4),'ETC2');assert.equal(b.readUInt32LE(4),512);assert.equal(b.readUInt32LE(8),512);assert.equal(b.readUInt32LE(12),10);let expected=16;for(let i=0;i<10;i++)expected+=Math.ceil(Math.max(1,512>>i)/4)**2*8;assert.equal(b.length,expected);
}
console.log('ETC2 containers and all mip sizes: passed');
const {makeNavigation}=await import('../src/realistic/navigation.js');
class FakeDOM extends EventTarget{hidden=false;}
globalThis.window=new FakeDOM();globalThis.document=new FakeDOM();
const ground=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));ground.material.name='地面';ground.rotation.x=-Math.PI/2;
const rootScene=new THREE.Group();rootScene.add(ground);const camera=new THREE.PerspectiveCamera();camera.position.set(0,1.65,0);camera.lookAt(0,1.65,-1);camera.updateMatrixWorld();
const orbit={target:new THREE.Vector3(0,1.65,-1)},nav=makeNavigation({camera,orbit,root:rootScene,invalidate(){}});
const key=(type,code)=>{const e=new Event(type,{cancelable:true});Object.defineProperty(e,'code',{value:code});window.dispatchEvent(e);};
assert.equal(nav.groundAt(0,0,1.65),0);key('keydown','ArrowUp');nav.update(100);nav.update(150);assert(camera.position.z<0);key('keyup','ArrowUp');assert(!nav.update(200));nav.setMode('free');key('keydown','KeyQ');nav.update(250);nav.update(300);assert(camera.position.y>1.65);key('keyup','KeyQ');console.log('Navigation fixture: ground, forward, stop, free vertical: passed');
