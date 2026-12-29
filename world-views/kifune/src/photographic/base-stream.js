// GLB range reader + exact buffer-view subset assembly. Same-origin only.
// A server returning HTTP 200 is handled as the original whole-file path.
import * as THREE from 'three';
const align=n=>(n+3)&~3, clone=x=>structuredClone(x);
const ID=0x46546c67,JSON_ID=0x4e4f534a,BIN_ID=0x004e4942;
const M=(node)=>node.matrix?new THREE.Matrix4().fromArray(node.matrix):new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation||[0,0,0])),new THREE.Quaternion(...(node.rotation||[0,0,0,1])),new THREE.Vector3(...(node.scale||[1,1,1])));
export function parseHeader(b){
 const v=new DataView(b);if(v.getUint32(0,true)!==ID||v.getUint32(4,true)!==2||v.getUint32(16,true)!==JSON_ID)throw Error('Unsupported GLB');
 const n=v.getUint32(12,true),offset=28+n;if(b.byteLength<offset)return {need:offset,total:v.getUint32(8,true)};
 if(v.getUint32(24+n,true)!==BIN_ID)throw Error('GLB binary missing');
 return {doc:JSON.parse(new TextDecoder().decode(new Uint8Array(b,20,n))),offset,total:v.getUint32(8,true)};
}
export function planBase(doc,eye=[33.2,-7.4,42.4]){
 const roots=doc.scenes[doc.scene||0].nodes;
 if(roots.length!==1)throw Error('Expected one root');
 const root=roots[0],r=doc.nodes[root];if(!r.children||r.mesh!==undefined||doc.images?.length||doc.skins?.length||doc.animations?.length)throw Error('Unsupported scene structure');
 const rm=M(r),where=new THREE.Vector3(...eye),groups=new Map(),mats=doc.materials;
 function put(k,i){if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);}
 for(const i of r.children){
  const n=doc.nodes[i];if(n.children?.length||n.mesh===undefined)throw Error('Expected flat mesh children');
  if(/小石/.test(n.name||'')){put('pebbles',i);continue;}
  const mesh=doc.meshes[n.mesh],m=rm.clone().multiply(M(n)),box=new THREE.Box3();
  for(const p of mesh.primitives){const a=doc.accessors[p.attributes.POSITION];if(!a.min||!a.max)throw Error('Missing POSITION bounds');box.union(new THREE.Box3(new THREE.Vector3(...a.min),new THREE.Vector3(...a.max)).applyMatrix4(m));}
  const c=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()),names=mesh.primitives.map(p=>mats[p.material]?.name||'').join(' ');
  // Instanced objects are retained as one group because their per-instance
  // transforms are compressed. Ground and broad meshes must be available first.
  if(n.extensions?.EXT_mesh_gpu_instancing||/地面|砂利地|石段|道/.test(names)||size.x>30||size.z>30||box.distanceToPoint(where)<22)put('initial',i);
  else put(c.z>45?'approach':c.z>10?'middle':'shrine',i);
 }
 if(!groups.get('initial')?.length)throw Error('No initial geometry');
 return {root,groups:[...groups].sort((a,b)=>a[0]==='initial'?-1:b[0]==='initial'?1:a[0]==='pebbles'?1:b[0]==='pebbles'?-1: Math.abs(({approach:65,middle:27,shrine:0})[a[0]]-eye[2])-Math.abs(({approach:65,middle:27,shrine:0})[b[0]]-eye[2])).map(([name,nodes])=>({name,nodes}))};
}
export function subset(doc,root,ids){
 const j=clone(doc),r=clone(doc.nodes[root]);j.nodes=[r];r.children=ids.map((_,i)=>i+1);j.scenes=[{nodes:[0]}];j.scene=0;j.meshes=[];j.accessors=[];j.bufferViews=[];let offset=0,fallback=0;
 const segments=[],am=new Map(),vm=new Map(),mm=new Map();
 function view(i){if(vm.has(i))return vm.get(i);const v=clone(doc.bufferViews[i]),ext=v.extensions?.EXT_meshopt_compression;
  if(ext){if(ext.buffer!==0||v.buffer!==1)throw Error('Unsupported meshopt storage');const bytes=ext.byteLength;offset=align(offset);segments.push({start:ext.byteOffset||0,length:bytes,dest:offset});ext.byteOffset=offset;offset+=bytes;fallback=align(fallback);v.byteOffset=fallback;fallback+=v.byteLength;}
  else {if(v.buffer!==0)throw Error('Unsupported buffer');offset=align(offset);segments.push({start:v.byteOffset||0,length:v.byteLength,dest:offset});v.byteOffset=offset;offset+=v.byteLength;}
  const n=j.bufferViews.length;vm.set(i,n);j.bufferViews.push(v);return n;
 }
 function acc(i){if(am.has(i))return am.get(i);const a=clone(doc.accessors[i]);if(a.sparse||a.bufferView===undefined)throw Error('Unsupported accessor');a.bufferView=view(a.bufferView);let n=j.accessors.length;am.set(i,n);j.accessors.push(a);return n;}
 function mesh(i){if(mm.has(i))return mm.get(i);const m=clone(doc.meshes[i]);for(const p of m.primitives){if(p.targets||p.extensions)throw Error('Unsupported primitive extension');for(const k in p.attributes)p.attributes[k]=acc(p.attributes[k]);if(p.indices!==undefined)p.indices=acc(p.indices);}let n=j.meshes.length;mm.set(i,n);j.meshes.push(m);return n;}
 for(const i of ids){const n=clone(doc.nodes[i]);n.mesh=mesh(n.mesh);const attrs=n.extensions?.EXT_mesh_gpu_instancing?.attributes;if(attrs)for(const k in attrs)attrs[k]=acc(attrs[k]);j.nodes.push(n);}
 offset=align(offset);j.buffers[0].byteLength=offset;if(j.buffers[1])j.buffers[1].byteLength=fallback;
 return {doc:j,segments,bytes:offset};
}
export function makeGLB(plan,read){
 const json=new TextEncoder().encode(JSON.stringify(plan.doc)),n=align(json.length),total=28+n+plan.bytes,b=new ArrayBuffer(total),v=new DataView(b),a=new Uint8Array(b);
 v.setUint32(0,ID,true);v.setUint32(4,2,true);v.setUint32(8,total,true);v.setUint32(12,n,true);v.setUint32(16,JSON_ID,true);a.fill(32,20,20+n);a.set(json,20);v.setUint32(20+n,plan.bytes,true);v.setUint32(24+n,BIN_ID,true);
 for(const s of plan.segments)a.set(read(s.start,s.length),28+n+s.dest);return b;
}
function ranges(segments){
 const spans=segments.map(s=>[s.start,s.start+s.length-1]).sort((a,b)=>a[0]-b[0]),merged=[];
 for(const s of spans){const last=merged.at(-1);if(last&&s[0]-last[1]<16384)last[1]=Math.max(last[1],s[1]);else merged.push(s);}
 while(merged.length>12){let k=0;for(let i=1;i<merged.length-1;i++)if(merged[i+1][0]-merged[i][1]<merged[k+1][0]-merged[k][1])k=i;merged.splice(k,2,[merged[k][0],merged[k+1][1]]);}
 return merged;
}
export async function openBase(url,eye,onProgress=()=>{}){
 let transferred=0;const cache=[];
 // Cache absolute byte ranges so separate GLB chunks never re-download
 // shared/overlapping compressed blocks or speculative gap bytes.
 function gaps(a,b){let left=a;const out=[];for(const c of cache){if(c.b<left)continue;if(c.a>b)break;if(c.a>left)out.push([left,Math.min(b,c.a-1)]);left=Math.max(left,c.b+1);if(left>b)break;}if(left<=b)out.push([left,b]);return out;}
 function read(a,n){const b=a+n-1;for(const c of cache)if(c.a<=a&&c.b>=b)return c.data.subarray(a-c.a,b-c.a+1);
   const out=new Uint8Array(n);let pos=a;for(const c of cache){if(c.b<pos)continue;if(c.a>pos)break;const end=Math.min(b,c.b);out.set(c.data.subarray(pos-c.a,end-c.a+1),pos-a);pos=end+1;if(pos>b)return out;}throw Error('Missing cached bytes');
 }
 async function fetchRange(a,b){const r=await fetch(url,{headers:{Range:'bytes='+a+'-'+b}});if(!r.ok)throw Error('base.glb '+r.status);let data;if(r.body&&r.status===200){const rd=r.body.getReader(),chunks=[];let size=0;for(;;){const {value,done}=await rd.read();if(done)break;chunks.push(value);size+=value.byteLength;transferred+=value.byteLength;onProgress(transferred);}const all=new Uint8Array(size);let o=0;for(const c of chunks){all.set(c,o);o+=c.byteLength;}data=all.buffer;}else{data=await r.arrayBuffer();transferred+=data.byteLength;onProgress(transferred);}if(r.status===206){const m=/bytes (\d+)-(\d+)\/(\d+)/.exec(r.headers.get('Content-Range')||'');if(!m||Number(m[1])!==a||Number(m[2])-a+1!==data.byteLength)throw Error('Invalid Range response');cache.push({a,b:a+data.byteLength-1,data:new Uint8Array(data)});cache.sort((x,y)=>x.a-y.a);}return {status:r.status,data};}
 const first=await fetchRange(0,65535);
 if(first.status!==206)return {mode:'whole',initial:first.data,remaining:[],transferred:()=>transferred};
 let h=parseHeader(first.data);
 if(h.need){const r=await fetchRange(first.data.byteLength,h.need-1);if(r.status!==206)return {mode:'whole',initial:r.data,remaining:[],transferred:()=>transferred};h=parseHeader(read(0,h.need).buffer);}
 const p=planBase(h.doc,eye),remaining=p.groups.map(g=>({...g,plan:subset(h.doc,p.root,g.nodes)}));
 if(remaining.length<2){const r=await fetchRange(0,h.total-1);return {mode:'whole',initial:r.data,remaining:[],transferred:()=>transferred};}
 let queue=Promise.resolve();
 function get(g){const task=queue.then(async()=>{const rs=ranges(g.plan.segments).flatMap(([a,b])=>gaps(h.offset+a,h.offset+b));
   await Promise.all(rs.map(async ([a,b])=>{const q=await fetchRange(a,b);if(q.status!==206)throw Error('Range lost');}));
   return makeGLB(g.plan,(a,n)=>read(h.offset+a,n));
 });queue=task.catch(()=>{});return task;}
 const initial=await get(remaining.shift()),initialTransferred=transferred;return {mode:'range',initial,remaining,get,initialTransferred,transferred:()=>transferred,release(){cache.length=0;},groups:p.groups.map(g=>({name:g.name,nodes:g.nodes.length}))};
}
