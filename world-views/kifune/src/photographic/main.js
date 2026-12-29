import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { shared } from '../materials.js';
import { makeLight, lampVolume } from '../light.js';
import { makePlants } from '../realistic/plants.js';
import { tilePebbles } from '../realistic/pebbles.js';
import { adapt, PIXEL_RATIOS, PROFILES } from '../realistic/policy.js';
import {leafUV,loadAtlas} from '../realistic/surfaces.js';
import {photoLibrary,photoMaterial} from './photo.js';
import {curveLeaves} from './leaf-shape.js';
import {openBase} from './base-stream.js?v=2';
import {makeNearShadow} from '../realistic/shadow.js';
import {makeNavigation} from '../realistic/navigation.js';
import {prepareNoise} from '../realistic/prepare.js';
const $=id=>document.getElementById(id), T=window.kifune={engine:'photographic',ready:false};
const start=performance.now(), timings=T.timings={};
const say=(t,p)=>{$('say').textContent=t;$('fill').style.width=p+'%';$('bar').setAttribute('aria-valuenow',Math.round(p));};
const progress=t=>{$('load-state').textContent=t;};
const mark=k=>timings[k]=Math.round(performance.now()-start);
const press=(box,n)=>{for(const b of box.children)b.setAttribute('aria-pressed',b.textContent===n);};
const buttons=(box,list,click)=>box.append(...list.map(n=>{const b=document.createElement('button');b.type='button';b.textContent=n;b.onclick=()=>click(n);return b;}));
let renderer, scene, camera, orbit, light, plants, pebbles, defs, surfaces, nearShadow, nav, realistic=true, photos=true, hdr=true, upgradeTask=null, originalEnv=null, views=[], dirty=true, auto=true, state={res:2,lod:2,bad:0,good:0}, mode='自動';
let timeSeq=0, nightPromise=null, lastRender=0, windowStart=0, frames=0, lastUI=0, stopped=false;
const target=matchMedia('(pointer:coarse)').matches?30:60;
const cache=new Map();
const material=(name,fan,bake=false)=>{const key=[name,fan,bake].join();if(!cache.has(key))cache.set(key,photoMaterial({...defs.get(name),fan},bake,surfaces,nearShadow));return cache.get(key);};
const invalidate=()=>{dirty=true;};
function size(){
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,PIXEL_RATIOS[state.res]));
  renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  if(light)light.G.px.value=renderer.domElement.height/(2*Math.tan(camera.fov*Math.PI/360));
  invalidate();
}
async function bytes(url,on=()=>{}){
  const r=await fetch(url);if(!r.ok)throw Error(url+' '+r.status);
  if(!r.body){const b=await r.arrayBuffer();on(b.byteLength);return b;}
  const total=Number(r.headers.get('content-length')), reader=r.body.getReader();
  let direct=total>0?new Uint8Array(total):null, offset=0, fallback=[];
  for(;;){const {value,done}=await reader.read();if(done)break;
    if(direct&&offset+value.length<=direct.length)direct.set(value,offset);
    else {if(direct){fallback.push(direct.subarray(0,offset));direct=null;}fallback.push(value);}
    offset+=value.length;on(offset);
  }
  if(direct)return offset===direct.length?direct.buffer:direct.slice(0,offset).buffer;
  const b=new Uint8Array(offset);let o=0;for(const c of fallback){b.set(c,o);o+=c.length;}return b.buffer;
}
function fans(geo,q){
  const count=geo.attributes.position.count,n=count/q;
  if(!Number.isInteger(n)||q<3)throw Error('Invalid leaf geometry');
  const ix=new (count<=65535?Uint16Array:Uint32Array)(n*(q-2)*3);let k=0;
  for(let i=0;i<n;i++)for(let j=1;j<q-1;j++){ix[k++]=i*q;ix[k++]=i*q+j;ix[k++]=i*q+j+1;}
  geo.setIndex(new THREE.BufferAttribute(ix,1));
}
async function load(data,curved=false){
  const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
  const {scene:g}=await loader.parseAsync(data,'');g.updateMatrixWorld(true);
  g.traverse(o=>{if(!o.isMesh)return;let q=o.geometry.userData.fan;if(q){if(curved){const before=q;q=curveLeaves(o.geometry,q,o.material.name);if(before===q){fans(o.geometry,q);leafUV(o.geometry,q);}}else{fans(o.geometry,q);leafUV(o.geometry,q);}}o.material=material(o.material.name,q);o.castShadow=o.receiveShadow=true;});
  return g;
}
function showError(e){stopped=true;renderer?.setAnimationLoop(null);$('wait').hidden=false;say('描画できません: '+(e?.message||e),0);console.error(e);}
function updatePhotoEnv(){if(!light?.now)return;scene.environment=hdr&&surfaces.environment&&light.now.name==='昼'?surfaces.environment:originalEnv;scene.environmentIntensity=hdr&&surfaces.environment&&light.now.name==='昼'?.34:light.now.env;invalidate();}
function applyTime(n){
  const t=light.set(n,cache.values());originalEnv=scene.environment;updatePhotoEnv();surfaces.setSun(t);nearShadow.setSun(t);press($('times'),n);
  if(plants){plants.setLight(t);plants.shadow(camera,state.lod);}
  else renderer.shadowMap.needsUpdate=true;
  invalidate();
}
T.look=n=>{nav?.reset();nearShadow?.invalidate();const v=views.find(v=>v.name===n);if(!v)return;camera.position.set(...v.eye);orbit.target.set(...v.look);camera.fov=innerWidth<innerHeight?68:v.fov;size();orbit.update();plants?.update(camera,state.lod,true);press($('views'),n);};
T.time=async n=>{
  const seq=++timeSeq;
  try {
    if(n!=='昼'&&!nightPromise){progress('夜間照明を読み込み中');nightPromise=lampVolume().catch(e=>{nightPromise=null;throw e;});}
    if(n!=='昼')await nightPromise;
    if(seq!==timeSeq)return;
    applyTime(n);progress(T.ready?'読み込み完了':'植物を読み込み中');
  }catch(e){progress('夜間照明の読み込みに失敗しました');console.error(e);}
};
T.quality=n=>{
  mode=n;auto=n==='自動';state={...(auto?{res:2,lod:2}:PROFILES[n]||PROFILES['標準']),bad:0,good:0};
  windowStart=0;frames=0;lastRender=0;press($('quality'),n);size();
};
T.getQuality=()=>({mode,...state,target,dpr:renderer.getPixelRatio()});
T.continuous=false;
T.frame=(now=performance.now())=>{
  if(stopped||document.hidden)return;
  const walking=nav?.update(now);const changed=orbit.update()||walking;
  const deferred=plants?.pending&&plants.update(camera,state.lod);
  if(!dirty&&!changed&&!T.continuous&&!deferred){
    if(lastRender&&now-lastRender>250){lastRender=0;windowStart=0;frames=0;$('fps').textContent='静止中・描画待機';}
    return;
  }
  dirty=false;
  pebbles?.update(camera,state.lod);plants?.update(camera,state.lod);
  nearShadow.update(camera,realistic&&state.lod>=2&&light.now.sunPower>.15,now);
  surfaces.photoOn.value=photos&&state.lod>=1?1:0;
  renderer.render(scene,camera);
  if(T.ready&&state.lod>=3&&photos&&!upgradeTask){upgradeTask=surfaces.upgradePhoto().then(r=>{T.photoUpgrades=r;mark('photoHighReady');});}
  const gap=lastRender?now-lastRender:0;
  if(!lastRender||gap>500){windowStart=now;frames=0;}
  lastRender=now;frames++;
  if(now-lastUI>500){
    const elapsed=now-windowStart;
    const fps=elapsed>0?Math.round((frames-1)*1000/elapsed):0;
    $('fps').textContent=(fps?fps+' FPS・':'')+Math.round(renderer.info.render.triangles/1e4)+'万 tris・'+renderer.info.render.calls+' calls';
    $('quality-state').textContent='解像度 '+renderer.getPixelRatio().toFixed(2)+' / 植物 L'+state.lod+(plants?.budget?' / 植物 '+Math.round(plants.budget.triangles/10000)+'万 tris':'');lastUI=now;
  }
  if(now-windowStart>=1000){
    const ms=(now-windowStart)/Math.max(1,frames-1);
    if(auto&&T.ready&&!T.benchmarking){
      const next=adapt(state,ms,target);
      const resChange=next.res!==state.res,lodChange=next.lod!==state.lod;state=next;
      if(resChange)size();if(lodChange)invalidate();
    }
    windowStart=now;frames=1;
  }
};
try {
  renderer=new THREE.WebGLRenderer({canvas:$('view'),antialias:true,powerPreference:'high-performance'});
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  scene=new THREE.Scene();surfaces=photoLibrary(renderer,invalidate);nearShadow=makeNearShadow(renderer,scene);camera=new THREE.PerspectiveCamera(50,1,.15,600);orbit=new OrbitControls(camera,renderer.domElement);scene.add(camera);orbit.enableDamping=true;orbit.maxDistance=120;orbit.minDistance=.5;
  orbit.addEventListener('change',invalidate);orbit.addEventListener('start',()=>{press($('views'),null);invalidate();});
  Object.assign(T,{renderer,scene,camera,orbit,THREE,invalidate});
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();showError(Error('WebGLコンテキストが失われました。再読み込みしてください'));});
  addEventListener('resize',size);document.addEventListener('visibilitychange',()=>{lastRender=windowStart=frames=0;invalidate();});size();
  // Request base and metadata together. Low-priority vegetation starts after first paint.
  const J=u=>fetch('data/'+u).then(r=>{if(!r.ok)throw Error(u+' '+r.status);return r.json();});
  const noisePromise=prepareNoise();
  const reportBase=g=>say('社殿と石段を読み込んでいます',Math.min(90,90*g/11518312));
  const baseBytes=openBase('models/base.glb',[33.2,-7.4,42.4],reportBase).catch(async e=>{console.warn('Range fallback',e);return {mode:'whole',initial:await bytes('models/base.glb',reportBase),remaining:[]};});
  const [[M,V,H,L],baseResult]=await Promise.all([Promise.all(['materials.json','views.json','times.json','lamps.json'].map(J)),baseBytes]);mark('baseDownload');
  defs=new Map(M.map(m=>[m.name,m]));views=V;shared.noise.value=await noisePromise;mark('noisePrepared');
  // Valid 3D sampler placeholders until night is requested.
  const dummy=new THREE.Data3DTexture(new Uint8Array(4),1,1,1);dummy.needsUpdate=true;shared.lightA.value=shared.lightB.value=dummy;
  // Forest air perspective; retain original night balance and reference page.
  const profiles=H.map(t=>t.name==='昼'?{...t,fogNear:28,fogFar:195,fog:'#c3d1c9',fill:1.22,env:.55,groundLight:'#62634a'}:t);
  light=makeLight(scene,renderer,profiles,L);
  buttons($('times'),H.map(t=>t.name),T.time);buttons($('views'),V.map(v=>v.name),T.look);buttons($('quality'),['自動','軽い','標準','きれい'],T.quality);press($('quality'),'自動');
  const base=new THREE.Group(),tileSets=[];scene.add(base);T.baseMode=baseResult.mode;T.baseGroups=baseResult.groups||[];
  pebbles=T.pebbles={update(c,l){tileSets.forEach(x=>x.update(c,l));},tiles:[]};
  function attachBase(g,addCandidates=false){
    base.add(g);base.updateMatrixWorld(true);const tiles=tilePebbles(g);tileSets.push(tiles);pebbles.tiles.push(...tiles.tiles);
    if(addCandidates)g.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||!/^(地面|道|砂利地|石段|石_段白|石_板|石_白)/.test(o.material?.name||''))return;o.geometry.computeBoundingBox();nav.candidates.push({o,box:o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)});});
    renderer.shadowMap.needsUpdate=true;nearShadow.invalidate();invalidate();
  }
  try{attachBase(await load(baseResult.initial));}catch(e){if(baseResult.mode!=='range')throw e;console.warn('Initial subset fallback',e);attachBase(await load(await bytes('models/base.glb',reportBase)));baseResult.remaining.length=0;T.baseMode='whole-fallback';}mark('baseDecoded');
  nav=makeNavigation({camera,orbit,root:base,canvas:$('view'),pad:$('dpad'),invalidate,onMove:()=>press($('views'),null),onMode:v=>{$('nav-mode').textContent=v==='walk'?'歩行':'自由移動';$('dpad').dataset.mode=v;}});
  $('nav-mode').onclick=()=>nav.setMode(nav.mode==='walk'?'free':'walk');
  $('detail-toggle').onclick=()=>{realistic=!realistic;surfaces.uniforms.surfaceOn.value=realistic?1:0;$('detail-toggle').setAttribute('aria-pressed',String(realistic));nearShadow.invalidate();invalidate();};T.navigation=nav;
  $('photo-toggle').onclick=()=>{photos=!photos;$('photo-toggle').setAttribute('aria-pressed',String(photos));surfaces.photoOn.value=photos?1:0;invalidate();};
  $('hdr-toggle').onclick=()=>{hdr=!hdr;$('hdr-toggle').setAttribute('aria-pressed',String(hdr));updatePhotoEnv();};

  T.look('石段');applyTime('昼');T.frame();mark('firstRender');$('wait').hidden=true;$('ui').hidden=false;progress('植物を読み込み中');
  renderer.setAnimationLoop(T.frame);
  // Give the browser a chance to paint the base scene before decoding vegetation.
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  if(baseResult.remaining.length){
    try{for(const group of baseResult.remaining){progress('建築の追加読み込み：'+group.name);attachBase(await load(await baseResult.get(group)),true);mark('base_'+group.name);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}}
    catch(e){console.warn('Base range fallback',e);const full=await load(await bytes('models/base.glb'));base.clear();tileSets.length=0;pebbles.tiles.length=0;nav.candidates.length=0;attachBase(full,true);T.baseMode='whole-fallback';}
  }
  baseResult.release?.();mark('baseFullReady');
  const [P,Pbuffer,atlas,manifest]=await Promise.all([J('plants.json'),bytes('models/stream/preview.glb'),loadAtlas(),fetch('models/stream/manifest.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json();})]);mark('previewDownload');
  const model=await load(Pbuffer);mark('previewDecoded');
  plants=T.plants=makePlants(scene,renderer,model,P,material,defs,light,atlas);mark('plantPrepared');
  applyTime(light.now.name);T.previewReady=true;mark('previewReady');invalidate();
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const surfaceTask=surfaces.load().then(result=>{T.materialLoads=result;mark('materialsReady');});
  const photoTask=surfaces.loadPhoto().then(r=>{T.photoLoads=r;mark('photoReady');});
  const envTask=surfaces.loadEnv().then(()=>{mark('hdrReady');updatePhotoEnv();}).catch(e=>console.warn('HDR fallback',e));
  const normalTask=atlas.loadNormal().then(t=>{plants.setAtlasNormal(t);mark('atlasNormalReady');invalidate();}).catch(e=>console.warn('Atlas normal fallback',e));
  const pending=Object.keys(manifest).filter(k=>k!=='preview');T.chunks=[];
  while(pending.length){
    const score=k=>{let d=Infinity;for(const p of P)if(manifest[k].models.includes(p.name+'_近'))for(const a of p.at)d=Math.min(d,Math.hypot(a[0]-camera.position.x,a[2]-camera.position.z));return d;};
    pending.sort((a,b)=>score(a)-score(b));const k=pending.shift();progress('近景の植物 '+(T.chunks.length+1)+'/3');
    try{const g=await load(await bytes('models/stream/'+manifest[k].file),true);plants.attachNear(g);plants.update(camera,state.lod,true);nearShadow.invalidate();T.chunks.push(k);mark('chunk_'+k);invalidate();}catch(e){console.warn('LOD chunk failed',k,e);}
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  }
  await Promise.all([surfaceTask,normalTask,photoTask,envTask]);T.ready=true;mark('ready');progress(T.chunks.length===3?'読み込み完了':'一部の近景モデルは簡易表示');invalidate();

} catch(e){if(renderer&&timings.firstRender){progress('植物の読み込みに失敗: '+e.message);console.error(e);}else showError(e);}
