import fs from 'node:fs';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const root=new URL('../',import.meta.url),vendor=new URL('vendor/three/',root);
registerHooks({resolve(s,c,n){if(s==='three')return n(new URL('three.module.min.js',vendor).href,c);if(s.startsWith('three/addons/'))return n(new URL(s.slice(6),vendor).href,c);return n(s,c);}});
const THREE=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js'),{MeshoptDecoder}=await import('three/addons/libs/meshopt_decoder.module.js'),{curveLeaves}=await import('../src/photographic/leaf-shape.js'),{photoMaterial}=await import('../src/photographic/photo.js'),{makePlants}=await import('../src/realistic/plants.js'),{leafUV}=await import('../src/realistic/surfaces.js'),{parseHeader,subset,makeGLB}=await import('../src/photographic/base-stream.js');
globalThis.ProgressEvent??=class ProgressEvent{};
const read=p=>JSON.parse(fs.readFileSync(new URL(p,root))),P=read('data/plants.json'),V=read('data/views.json'),meta=read('assets/realistic/trees.json'),M=read('data/materials.json'),manifest=read('models/stream/manifest.json');
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const buf=p=>{const b=fs.readFileSync(new URL(p,root));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
function fans(g,q){const a=[];for(let i=0;i<g.attributes.position.count;i+=q)for(let j=1;j<q-1;j++)a.push(i,i+j,i+j+1);g.setIndex(a);leafUV(g,q);}
let leafCount=0,curves=0,oldTris=0,newTris=0;
async function load(p,curved=false){const {scene:g}=await loader.parseAsync(buf(p),'');g.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position,q=o.geometry.userData.fan;if(!q)return;if(curved){const before=Array.from({length:a.count},(_,i)=>[a.getX(i),a.getY(i),a.getZ(i)]).flat(),n=a.count/q,k=curveLeaves(o.geometry,q,o.material.name);assert.equal(k,q+1);const after=o.geometry.attributes.position;for(let i=0;i<n;i++)for(let j=0;j<q;j++)for(let c=0;c<3;c++)assert.equal(after.array[(i*k+j)*3+c],before[(i*q+j)*3+c]);assert.equal(o.geometry.index.count,n*q*3);assert(after.array.every(Number.isFinite));leafCount+=n;curves++;oldTris+=n*(q-2);newTris+=n*q;}else fans(o.geometry,q);});return g;}
const preview=await load('models/stream/preview.glb'),api=makePlants(new THREE.Scene(),{domElement:{clientHeight:768}},preview,P,()=>{},new Map(),{},{meta,color:new THREE.Texture(),normal:new THREE.Texture()});
for(const k of ['maple','cedar','other'])api.attachNear(await load('models/stream/'+manifest[k].file,true));
console.log({leafCount,curves,oldTris,newTris,extra:newTris-oldTris});
const rows=[];for(const v of V){const c=new THREE.PerspectiveCamera(v.fov,1366/768,.15,600);c.position.set(...v.eye);c.lookAt(...v.look);api.update(c,2,true);assert.equal(api.budget.grassDropped,0);rows.push({view:v.name,triangles:api.budget.triangles,legacy:api.budget.legacyEstimate,shown:api.shown.join('/')});}
console.table(rows);
for(const d of M){const u={value:null},lib={uniforms:{},maps:new Proxy({},{get:()=>u}),photoMaps:new Proxy({},{get:()=>({color:u,nra:u,ready:u})}),photoOn:u,scan:{color:u,normal:u,ready:u}};let m=photoMaterial({...d,fan:4},false,lib,{uniforms:{}}),sh=THREE.ShaderLib[d.kind==='leafm'?'lambert':'standard'],s={vertexShader:sh.vertexShader,fragmentShader:sh.fragmentShader,uniforms:{}};m.onBeforeCompile(s);if(m.customProgramCacheKey().includes('|photo|')){assert(s.fragmentShader.includes('vec2 photoUV'));assert(s.fragmentShader.includes('photoPacked.a'));assert(s.fragmentShader.includes('phN'));}}
const data=buf('models/plants.glb'),h=parseHeader(data),rootIdx=h.doc.scenes[0].nodes[0],ids=h.doc.nodes[rootIdx].children;
let originalMeshCount=0,subsetMeshCount=0;
const orig=(await loader.parseAsync(data,'' )).scene;orig.traverse(o=>{if(o.isMesh)originalMeshCount++;});
for(let i=0;i<ids.length;i+=5){const p=subset(h.doc,rootIdx,ids.slice(i,i+5));const b=makeGLB(p,(a,n)=>new Uint8Array(data,h.offset+a,n));const g=(await loader.parseAsync(b,'')).scene;g.traverse(o=>{if(o.isMesh)subsetMeshCount++;});}
assert.equal(originalMeshCount,subsetMeshCount);
const hdr=fs.readFileSync(new URL('assets/photographic/garden.rgbe',root));assert.equal(hdr.length,512*256*4);let max=0;for(let i=0;i<hdr.length;i+=4)max=Math.max(max,Math.max(hdr[i],hdr[i+1],hdr[i+2])*2**(hdr[i+3]-136));assert(max>100);
console.log({originalMeshCount,subsetMeshCount,hdrMax:max});console.log('PASS: leaf coordinates preserved, CPU LOD, shader injection, GLB subsets, HDRI radiance');
const {openBase}=await import('../src/photographic/base-stream.js');
const whole=subset(h.doc,rootIdx,ids);for(let i=1;i<whole.doc.nodes.length;i++){const n=whole.doc.nodes[i];n.translation=[i===1?0:120+i*3,0,0];if(i===2)n.name='小石 fixture';}
const spatial=makeGLB(whole,(a,n)=>new Uint8Array(data,h.offset+a,n));
const originalFetch=globalThis.fetch;
try{
 globalThis.fetch=async (url,opts)=>{const m=/bytes=(\d+)-(\d+)/.exec(opts?.headers?.Range||'');if(!m)return new Response(spatial);let a=+m[1],b=Math.min(+m[2],spatial.byteLength-1);return new Response(spatial.slice(a,b+1),{status:206,headers:{'Content-Range':`bytes ${a}-${b}/${spatial.byteLength}`}});};
 const opened=await openBase('fixture',[0,0,0]);assert.equal(opened.mode,'range');let cnt=0;
 for(const b of [opened.initial,...await Promise.all(opened.remaining.map(g=>opened.get(g)))]){const g=(await loader.parseAsync(b,'')).scene;g.traverse(o=>{if(o.isMesh)cnt++;});}
 assert.equal(cnt,originalMeshCount);assert(opened.transferred()<=spatial.byteLength);console.log('Range 206 synthetic fixture: exact mesh count '+cnt+', bytes '+opened.transferred()+'/'+spatial.byteLength);opened.release();
 globalThis.fetch=async()=>new Response(spatial);const fallback=await openBase('fixture',[0,0,0]);assert.equal(fallback.mode,'whole');assert.equal(fallback.initial.byteLength,spatial.byteLength);console.log('Range 200 fallback: exact full GLB');
}finally{globalThis.fetch=originalFetch;}
