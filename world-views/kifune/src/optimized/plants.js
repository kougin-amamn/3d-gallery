// 木と下草。近く=細かい形、中くらい=葉を減らした形、遠く=絵を貼った板
import * as THREE from 'three';
import { shared, LAMP } from '../materials.js';
import { pixels, treeLOD, LOD_SCALE } from './policy.js';
export const DIST = { grass: 30 };
export const BUDGET = [120000, 250000, 500000, 900000, 1800000];
function thinGeometry(g,stride=3) {
  const q=g.userData.fan, index=g.index;
  if(!q||!index) return g;
  const per=(q-2)*3, source=index.array, values=[];
  for(let i=0;i<source.length;i+=per*stride)for(let j=0;j<per&&i+j<source.length;j++)values.push(source[i+j]);
  const result=new THREE.BufferGeometry();
  for(const [name,a] of Object.entries(g.attributes))result.setAttribute(name,a);
  result.setIndex(new THREE.BufferAttribute(new source.constructor(values),1));
  result.boundingBox=g.boundingBox?.clone()||null;result.boundingSphere=g.boundingSphere?.clone()||null;
  return result;
}
const tris=g=>(g.index?.count||g.attributes.position.count)/3;
export function makePlants(scene, renderer, model, list, material, defs, light) {
  const parts = new Map(); model.updateMatrixWorld(true);
  model.traverse(o => { if (!o.isMesh) return; let n = o; while (n && !/_(近|中)$/.test(n.name)) n = n.parent; const k = n.name; if (!parts.has(k)) parts.set(k, []); parts.get(k).push(o); });
  const S = [], tmp = new THREE.Matrix4(), W = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const total = list.filter(p => p.kind === '木').reduce((s, p) => s + p.at.length, 0);
  for (const p of list) {
    const box = new THREE.Box3(); for (const o of parts.get(p.name + '_近')) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2, N = p.at.length, s = { ...p, N, c, r, box, pos: new Float32Array(N * 4), lod: [], previous: new Int8Array(N).fill(-1) };
    p.at.forEach(([x, y, z, k, a], i) => { const v = c.clone().multiplyScalar(k).applyAxisAngle(Y, a); s.pos.set([x + v.x, y + v.y, z + v.z, r * k], i * 4); });
    for (const lv of (p.kind==='木'?['_近','_中']:['_近','_中','_低'])) {
      let P = parts.get(p.name + lv);
      if(!P && p.kind!=='木') P=parts.get(p.name+'_近').map(o=>({geometry:thinGeometry(o.geometry,lv==='_低'?8:3),material:o.material,matrixWorld:o.matrixWorld}));
      if (!P) continue;
      s.lod.push(P.map(o => { const M = new Float32Array(N * 16); p.at.forEach(([x, y, z, k, a], i) => { W.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(Y, a), new THREE.Vector3(k, k, k)); tmp.multiplyMatrices(W, o.matrixWorld).toArray(M, i * 16); });
        const im = new THREE.InstancedMesh(o.geometry, o.material, N); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.receiveShadow = true; im.castShadow = p.kind === '木'; scene.add(im); return { im, M }; }));
    }
    s.cost=s.lod.map(l=>l.reduce((n,{im})=>n+tris(im.geometry),0)); S.push(s);
  }
  // 遠くの木の絵を、読み込み時に1回だけ描く(横からと、斜め上から)
  const T = S.filter(s => s.kind === '木'), cell = 256, rt = new THREE.WebGLRenderTarget(cell * T.length, cell * 2, { type: THREE.HalfFloatType, samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100), old = [renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha(), renderer.autoClear, renderer.getRenderTarget()];
  renderer.setRenderTarget(rt); renderer.setClearColor('#3a5420', 0); renderer.clear(); renderer.autoClear = false; rt.scissorTest = true;
  T.forEach((s, i) => { const sc = new THREE.Scene(); for (const o of parts.get(s.name + '_近')) { const m = new THREE.Mesh(o.geometry, material(o.material.name, o.geometry.userData.fan, true)); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); sc.add(m); }
    for (const v of [0, 1]) { const e = v ? .85 : .08; cam.left = cam.bottom = -s.r; cam.right = cam.top = s.r; cam.position.set(0, Math.sin(e), Math.cos(e)).multiplyScalar(s.r * 2 + 1).add(s.c); cam.far = s.r * 5; cam.lookAt(s.c); cam.updateProjectionMatrix(); rt.viewport.set(i * cell, v * cell, cell, cell); rt.scissor.set(i * cell, v * cell, cell, cell); renderer.setRenderTarget(rt); renderer.render(sc, cam); } });
  renderer.setRenderTarget(old[3]); renderer.autoClear = old[2]; renderer.setClearColor(old[0], old[1]);
  const far = new THREE.InstancedBufferGeometry(); far.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); far.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4), Bc = new THREE.InstancedBufferAttribute(new Float32Array(total), 1); A.setUsage(THREE.DynamicDrawUsage); Bc.setUsage(THREE.DynamicDrawUsage); far.setAttribute('at', A); far.setAttribute('cell', Bc); far.instanceCount = 0;
  const U = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared, map: { value: rt.texture }, cols: { value: T.length }, amb: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3() } };
  const board = new THREE.Mesh(far, new THREE.ShaderMaterial({ uniforms: U, fog: true, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 at;attribute float cell;uniform float cols;varying vec2 u;varying vec3 w;varying vec2 q;
#include <fog_pars_vertex>
void main(){vec3 d=normalize(cameraPosition-at.xyz);float up=step(.42,d.y);vec3 r=normalize(cross(vec3(0,1,0),d)),v=up>.5?cross(d,r):vec3(0,1,0);q=position.xy;w=at.xyz+(r*position.x+v*position.y)*at.w;
u=vec2((cell+.004+(position.x*.5+.5)*.992)/cols,(up+.004+(position.y*.5+.5)*.992)*.5);vec4 mvPosition=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform sampler2D map;uniform vec3 amb,sunC,sunD;varying vec2 u;varying vec3 w;varying vec2 q;${LAMP}
#include <fog_pars_fragment>
void main(){vec4 t=texture2D(map,u);if(t.a<.42)discard;vec3 n=normalize(vec3(q.x,q.y+.5,.6));vec3 r=normalize(cross(vec3(0,1,0),normalize(cameraPosition-w)));float s=.35+.65*max(0.,dot(normalize(r*q.x+vec3(0,q.y+.45,0)+normalize(cameraPosition-w)*.5),sunD));
vec3 c=t.rgb/max(t.a,.42)*((amb*(.6+.4*q.y)+sunC*s*(.42+.22*q.y))*.3183+(lamps>0.?lampLight(w,vec3(0,1,0),1.):vec3(0.)));gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}` })); board.frustumCulled = false; scene.add(board);
  const view = new THREE.Vector3(), fr = new THREE.Frustum(), pv = new THREE.Matrix4(), sp = new THREE.Sphere(), last = new THREE.Matrix4(); let lk = -1, lastUpdate = -Infinity; const API = { S, board, rt, shown: [0, 0, 0, 0], far: true, pending:false };
  function put(L, i, n, k) { for (const { im, M } of L) { const a = im.instanceMatrix.array, o = n * 16, b = i * 16; for (let j = 0; j < 16; j++) a[o + j] = M[b + j]; if (k < 1) for (let j = 0; j < 12; j++) a[o + j] *= k; } }
  const done = (L, n) => { for (const { im } of L) { im.count = n; im.visible = n > 0; if (n) { im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true; } } };
  API.update = (camera, level = 2, force) => {           // 見える木だけを、距離で3つに分ける
    camera.updateMatrixWorld(); pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (!force && lk === level && pv.equals(last)) {API.pending=false;return false;}
    const now=performance.now();if(!force&&lk===level&&now-lastUpdate<65){API.pending=true;return false;}
    lastUpdate=now;API.pending=false;last.copy(pv);lk=level; fr.setFromProjectionMatrix(pv); const focal = renderer.domElement.clientHeight / (2 * Math.tan(camera.fov * Math.PI / 360)); const scale = LOD_SCALE[level]; let f = 0; API.shown = [0, 0, 0, 0];
    // Collect in-view candidates, then allocate high-detail geometry by projected
    // importance. Distant trees always retain an impostor, even over budget.
    const trees=[], grass=[];let legacyCost=0;const counts=new Map(S.map(s=>[s,[0,0,0]]));
    for (const s of S) {
      const g=s.kind!=='木', col=T.indexOf(s);
      for(let i=0;i<s.N;i++){
        const x=s.pos[i*4],y=s.pos[i*4+1],z=s.pos[i*4+2],r=s.pos[i*4+3];
        sp.center.set(x,y,z);sp.radius=r;if(!fr.intersectsSphere(sp))continue;
        view.copy(sp.center).applyMatrix4(camera.matrixWorldInverse);
        const px=pixels(r,-view.z,focal), d=Math.hypot(x-camera.position.x,(y-camera.position.y)*(g?1:.6),z-camera.position.z);
        // Estimate the original default (k=.85) geometry workload in this view.
        if(g){if(d<25.5)legacyCost+=s.cost[0];}
        else legacyCost+=d<11.05?s.cost[0]:d<34?s.cost[1]:2;
        if(g && (px<4*scale || d>DIST.grass*[.55,.7,.85,1,1.25][level]))continue;
        let desired=g?(px>=110*scale?0:1):treeLOD(px,level,s.previous[i]);
        // A large distant canopy should not spend the entire near-leaf budget.
        if(!g&&desired===0&&d>[11,14,18,24,45][level])desired=1;
        if(!g&&d>[28,34,42,60,100][level])desired=2;
        (g?grass:trees).push({s,i,x,y,z,r,px,col,desired});
      }
    }
    if(level<=2&&legacyCost<2000)for(const c of trees)c.desired=2;
    const priority=(a,b)=>b.px-a.px;
    trees.sort(priority);grass.sort(priority);
    const budget=level===4?BUDGET[level]:Math.min(BUDGET[level],Math.max(8000,Math.floor(legacyCost*[.4,.55,.75,1][level])));let treeLeft=Math.floor(budget*.65),grassLeft=budget-treeLeft,used=0;
    // First preserve all affordable silhouettes at middle LOD, then improve
    // the most visible near trees. This avoids a few hero trees consuming
    // the budget while nearby neighbours abruptly become flat sprites.
    let heroLeft=Math.floor(treeLeft*.48);
    for(const c of trees){
      c.lv=2;
      if(c.desired===0&&c.s.cost[0]<=heroLeft){
        c.lv=0;heroLeft-=c.s.cost[0];treeLeft-=c.s.cost[0];
      }
    }
    for(const c of trees){
      if(c.lv===2&&c.desired<2&&c.s.cost[1]<=treeLeft){c.lv=1;treeLeft-=c.s.cost[1];}
    }
    for(const c of trees){
      if(c.desired===0&&c.lv===1&&c.s.cost[0]-c.s.cost[1]<=treeLeft){treeLeft-=c.s.cost[0]-c.s.cost[1];c.lv=0;}
    }
    for(const c of trees){
      const {s,i,x,y,z,r,col,lv}=c;s.previous[i]=c.desired;
      if(lv<2){put(s.lod[lv],i,counts.get(s)[lv]++,1);used+=s.cost[lv];}
      else {A.array.set([x,y,z,r],f*4);Bc.array[f++]=col;used+=2;}
    }
    grassLeft+=treeLeft;
    // Allocate a low-detail representation first so the forest floor does not
    // disappear. Upgrade nearby plants with the remaining triangle budget.
    for(const c of grass){
      c.lv=-1;
      if(c.s.cost[2]<=grassLeft){c.lv=2;grassLeft-=c.s.cost[2];}
    }
    for(const c of grass){
      if(c.lv!==2)continue;
      const s=c.s;
      if(s.cost[1]-s.cost[2]<=grassLeft){grassLeft-=s.cost[1]-s.cost[2];c.lv=1;}
      if(c.desired===0&&c.lv===1&&s.cost[0]-s.cost[1]<=grassLeft){grassLeft-=s.cost[0]-s.cost[1];c.lv=0;}
    }
    for(const c of grass){
      if(c.lv<0)continue;
      const {s,i,px,lv}=c,k=Math.min(1,Math.max(.15,(px-4*scale)/(5*scale)));
      put(s.lod[lv],i,counts.get(s)[lv]++,k);used+=s.cost[lv];
    }
    for(const s of S){
      const [a,b,low]=counts.get(s);done(s.lod[0],a);if(s.lod[1])done(s.lod[1],b);if(s.lod[2])done(s.lod[2],low);
      if(s.kind==='木'){API.shown[0]+=a;API.shown[1]+=b;}else API.shown[3]+=a+b+low;
    }
    API.budget={limit:budget,legacyEstimate:legacyCost,triangles:used,candidates:trees.length+grass.length,grassDropped:grass.length-API.shown[3]};
    far.instanceCount = f; board.visible = f > 0; A.needsUpdate = Bc.needsUpdate = true; API.shown[2] = f;return true;
  };
  API.shadow = (camera, level) => {                       // 影は時間を変えたときだけ描く。中くらいの形で足りる
    for (const s of S) { if (s.kind !== '木') { done(s.lod[0], 0); if(s.lod[1])done(s.lod[1],0); if(s.lod[2])done(s.lod[2],0); continue; } let b = 0; for (let i = 0; i < s.N; i++) { const x = s.pos[i * 4], z = s.pos[i * 4 + 2]; if (x > -34 && x < 62 && z > -40 && z < 80) put(s.lod[1], i, b++, 1); } done(s.lod[0], 0); done(s.lod[1], b); }
    board.visible=false; renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); API.update(camera, level, true);
  };
  API.setLight = t => { const m = new THREE.Color(t.skyLight).lerp(new THREE.Color(t.groundLight), .35).multiplyScalar(t.fill + t.env * .8); U.amb.value.copy(m); U.sunC.value.set(t.sunColor).multiplyScalar(t.sunPower); U.sunD.value.set(...t.sun).normalize(); };
  return API;
}
