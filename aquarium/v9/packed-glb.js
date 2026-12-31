/** Small static fragments avoid host/file upload limit. Gzip is reconstructed
 * and decompressed entirely on-device; checks guard partial or stale deployments. */
export async function loadPackedGLB(name, progress=()=>{}){
 const base=new URL('./models/',import.meta.url);
 const descriptor=await fetch(new URL(name+'.json',base));
 if(!descriptor.ok)throw new Error('モデル情報の取得に失敗: '+descriptor.status);
 const m=await descriptor.json();
 if(!Array.isArray(m.parts)||!m.parts.length||!m.compressed||!m.bytes)throw new Error('モデル情報が不正');
 const compressed=new Uint8Array(m.compressed);
 let next=0,loaded=0;
 const offsets=[];let off=0;
 for(const p of m.parts){offsets.push(off);off+=p.bytes;}
 if(off!==m.compressed)throw new Error('モデルの分割情報が不正');
 async function worker(){
  for(;;){const i=next++;if(i>=m.parts.length)return;const p=m.parts[i];
   const res=await fetch(new URL(p.file,base));
   if(!res.ok)throw new Error('モデルパーツの取得に失敗: '+res.status);
   const data=new Uint8Array(await res.arrayBuffer());
   if(data.length!==p.bytes)throw new Error('モデルパーツのサイズ不一致');
   compressed.set(data,offsets[i]);loaded+=data.length;progress({loaded,total:m.compressed});
  }
 }
 await Promise.all(Array.from({length:Math.min(6,m.parts.length)},worker));
 if(typeof DecompressionStream==='undefined')throw new Error('ブラウザを更新してください');
 const decoded=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(decoded.byteLength!==m.bytes||new DataView(decoded).getUint32(0,true)!==0x46546c67)throw new Error('モデルの展開に失敗');
 return decoded;
}

