// 木と下草。近く=細かい形、中くらい=葉を減らした形、遠く=絵を貼った板
import * as THREE from 'three';
import { shared, LAMP } from './materials.js';
export const DIST = { near: 13, mid: 40, grass: 30 };
export function makePlants(scene, renderer, model, list, material, defs, light) {
  const parts = new Map(); model.updateMatrixWorld(true);
  model.traverse(o => { if (!o.isMesh) return; let n = o; while (n && !/_(近|中)$/.test(n.name)) n = n.parent; const k = n.name; if (!parts.has(k)) parts.set(k, []); parts.get(k).push(o); });
  const S = [], tmp = new THREE.Matrix4(), W = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const total = list.filter(p => p.kind === '木').reduce((s, p) => s + p.at.length, 0);
  for (const p of list) {
    const box = new THREE.Box3(); for (const o of parts.get(p.name + '_近')) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2, N = p.at.length, s = { ...p, N, c, r, box, pos: new Float32Array(N * 4), lod: [] };
    p.at.forEach(([x, y, z, k, a], i) => { const v = c.clone().multiplyScalar(k).applyAxisAngle(Y, a); s.pos.set([x + v.x, y + v.y, z + v.z, r * k], i * 4); });
    for (const lv of ['_近', '_中']) {
      const P = parts.get(p.name + lv); if (!P) continue;
      s.lod.push(P.map(o => { const M = new Float32Array(N * 16); p.at.forEach(([x, y, z, k, a], i) => { W.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(Y, a), new THREE.Vector3(k, k, k)); tmp.multiplyMatrices(W, o.matrixWorld).toArray(M, i * 16); });
        const im = new THREE.InstancedMesh(o.geometry, o.material, N); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.receiveShadow = true; im.castShadow = p.kind === '木'; scene.add(im); return { im, M }; }));
    }
    S.push(s);
  }
  // 遠くの木の絵を、読み込み時に1回だけ描く(横からと、斜め上から)
  const T = S.filter(s => s.kind === '木'), cell = 256, rt = new THREE.WebGLRenderTarget(cell * T.length, cell * 2, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100), old = [renderer.getClearColor(new THREE.Color()), renderer.getClearAlpha(), renderer.shadowMap.autoUpdate];
  renderer.setRenderTarget(rt); renderer.setClearColor('#3a5420', 0); renderer.clear(); renderer.autoClear = false; rt.scissorTest = true;
  T.forEach((s, i) => { const sc = new THREE.Scene(); for (const o of parts.get(s.name + '_近')) { const m = new THREE.Mesh(o.geometry, material(o.material.name, o.geometry.userData.fan, true)); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); sc.add(m); }
    for (const v of [0, 1]) { const e = v ? .85 : .08; cam.left = cam.bottom = -s.r; cam.right = cam.top = s.r; cam.position.set(0, Math.sin(e), Math.cos(e)).multiplyScalar(s.r * 2 + 1).add(s.c); cam.far = s.r * 5; cam.lookAt(s.c); cam.updateProjectionMatrix(); rt.viewport.set(i * cell, v * cell, cell, cell); rt.scissor.set(i * cell, v * cell, cell, cell); renderer.setRenderTarget(rt); renderer.render(sc, cam); } });
  renderer.setRenderTarget(null); renderer.autoClear = true; renderer.setClearColor(old[0], old[1]);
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
vec3 c=t.rgb/max(t.a,.42)*((amb*(.6+.4*q.y)+sunC*s*(.42+.22*q.y))*.3183+lampLight(w,vec3(0,1,0),1.));gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}` })); board.frustumCulled = false; scene.add(board);
  const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), sp = new THREE.Sphere(), last = new THREE.Matrix4(); let lk = 0; const API = { S, board, rt, shown: [0, 0, 0, 0], far: true };
  function put(L, i, n, k) { for (const { im, M } of L) { const a = im.instanceMatrix.array, o = n * 16, b = i * 16; for (let j = 0; j < 16; j++) a[o + j] = M[b + j]; if (k < 1) for (let j = 0; j < 12; j++) a[o + j] *= k; } }
  const done = (L, n) => { for (const { im } of L) { im.count = n; im.visible = n > 0; if (n) { im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true; } } };
  API.update = (camera, k = 1, force) => {           // 見える木だけを、距離で3つに分ける
    camera.updateMatrixWorld(); pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (!force && lk === k && pv.equals(last)) return; last.copy(pv); lk = k; fr.setFromProjectionMatrix(pv); const e = camera.position; let f = 0; API.shown = [0, 0, 0, 0];
    for (const s of S) {
      let a = 0, b = 0; const g = s.kind !== '木', col = T.indexOf(s);
      for (let i = 0; i < s.N; i++) { const x = s.pos[i * 4], y = s.pos[i * 4 + 1], z = s.pos[i * 4 + 2], r = s.pos[i * 4 + 3], d = Math.hypot(x - e.x, (y - e.y) * (g ? 1 : .6), z - e.z); if (g && d > DIST.grass * k) continue; sp.center.set(x, y, z); sp.radius = r; if (!fr.intersectsSphere(sp)) continue;
        if (g) put(s.lod[0], i, a++, Math.min(1, (DIST.grass * k - d) / 5 + .1)); else if (d < DIST.near * k) put(s.lod[0], i, a++, 1); else if (d < DIST.mid * k) put(s.lod[1], i, b++, 1); else { A.array.set([x, y, z, r], f * 4); Bc.array[f++] = col; } }
      done(s.lod[0], a); if (s.lod[1]) done(s.lod[1], b); API.shown[g ? 3 : 0] += a; API.shown[1] += b;
    }
    far.instanceCount = f; board.visible = f > 0; A.needsUpdate = Bc.needsUpdate = true; API.shown[2] = f;
  };
  API.shadow = (camera, k) => {                       // 影は時間を変えたときだけ描く。中くらいの形で足りる
    for (const s of S) { if (s.kind !== '木') { done(s.lod[0], 0); continue; } let b = 0; for (let i = 0; i < s.N; i++) { const x = s.pos[i * 4], z = s.pos[i * 4 + 2]; if (x > -34 && x < 62 && z > -40 && z < 80) put(s.lod[1], i, b++, 1); } done(s.lod[0], 0); done(s.lod[1], b); }
    renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); API.update(camera, k, true);
  };
  API.setLight = t => { const m = new THREE.Color(t.skyLight).lerp(new THREE.Color(t.groundLight), .35).multiplyScalar(t.fill + t.env * .8); U.amb.value.copy(m); U.sunC.value.set(t.sunColor).multiplyScalar(t.sunPower); U.sunD.value.set(...t.sun).normalize(); };
  return API;
}
