// 南国の木: フェニックス・ワシントニア・ソテツ・大きな葉の株・花木。形は data/nichinan/trees.glb(Blender で作成)、葉の絵と幹の肌は同じ所の webp。
// 近い・中くらい・遠い の3段の細かさを、点描のように混ぜながら切り替える。並木の影は、日の向きから見た木の影絵を1度だけ描き、道と草の色付けの中で落とす。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clamp } from './world.js';

export async function loadPalms(base) {
  const tl = new THREE.TextureLoader(), tex = async (f, srgb = true) => { const t = await tl.loadAsync(base + f); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const [glb, leaves, barkP, barkPN, barkW, barkWN] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(base + 'trees.glb'), tex('leaves.webp'), tex('bark_p.webp'), tex('bark_pn.webp', false), tex('bark_w.webp'), tex('bark_wn.webp', false)]);
  leaves.wrapS = leaves.wrapT = THREE.ClampToEdgeWrapping; const geo = {}; glb.scene.updateMatrixWorld(true);
  glb.scene.traverse((o) => { if (!o.isMesh) return; let g = o.geometry; if (!o.matrixWorld.equals(new THREE.Matrix4())) { g = g.clone(); for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k], f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } g.applyMatrix4(o.matrixWorld); } geo[o.name] = g; });
  return { geo, leaves, barkP, barkPN, barkW, barkWN };
}

const DITHER = `float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
const CELL = 512, MAX = 10;

// wrap(material, 追加の処理): 空気のかすみなどを付ける関数(コース側が渡す)
export function createPalms({ renderer, parent: g, keep, bin, pack, wrap, cfg }) {
  for (const t of [pack.leaves, pack.barkP, pack.barkPN, pack.barkW, pack.barkWN, ...Object.values(pack.geo)]) keep(t);
  const wind = { value: 0 }, sunView = { value: new THREE.Vector3() }, sunCol = { value: new THREE.Color() }, sunW = { value: new THREE.Vector3(0, 1, 0) }, kinds = new Map(), names = [...new Set(Object.keys(pack.geo).map((k) => k.split('_')[0]))];
  const rangeOf = () => ({ value: new THREE.Vector4(-1, -1, 1e9, 1e9) });
  const VERT = `#include <begin_vertex>
    vec3 ip = instanceMatrix[3].xyz; float iS = length(instanceMatrix[1].xyz), fd = distance(ip, cameraPosition) / iS, ph = ip.x * .31 + ip.z * .17; vFade = vec2(smoothstep(lodR.x, lodR.y, fd), 1. - smoothstep(lodR.z, lodR.w, fd));
    vec2 rad = position.xz; float reach = max(length(rad) - .35, 0.) * windK, az = atan(rad.y, rad.x), gust = .55 + .45 * sin(wind * .37 + ip.x * .02 - ip.z * .03);
    float sway = sin(wind * .8 + ph) * .012 * position.y * position.y * .06 * gust; transformed.x += sway; transformed.z += sway * .6;
    transformed.y += (sin(wind * 1.9 + az * 5. + ph) * .5 + sin(wind * 3.7 + az * 11. + ph * 2.) * .28) * .030 * reach * reach * gust; transformed.x += sin(wind * 1.3 + az * 7. + ph) * .022 * reach * gust; transformed.z += cos(wind * 1.6 + az * 4. + ph) * .018 * reach * gust;
    vRel = mat3(instanceMatrix) * (position - vec3(0., crownY, 0.)) / iS;`;
  function leafMat(range, crown, lod, tone, sway) {      // lod 0 の木は小葉が形なので絵の抜きは要らない(花木は 0 でも絵)
    const m = keep(new THREE.MeshStandardMaterial({ map: pack.leaves, vertexColors: true, side: THREE.DoubleSide, roughness: .58, envMapIntensity: .75, alphaToCoverage: lod > 0 }));
    wrap(m, (q) => {
      Object.assign(q.uniforms, { wind, sunView, sunCol, sunW, lodR: range, crownY: { value: crown }, windK: { value: sway } });
      q.vertexShader = 'uniform float wind, crownY, windK; uniform vec4 lodR; varying vec2 vFade; varying vec3 vRel;\n' + q.vertexShader.replace('#include <begin_vertex>', VERT);
      q.fragmentShader = `uniform vec3 sunView, sunCol, sunW; varying vec2 vFade; varying vec3 vRel; ${DITHER}\n` + q.fragmentShader
        .replace('#include <map_fragment>', `float dz = ign(gl_FragCoord.xy); if (dz >= vFade.x || dz < 1. - vFade.y) discard; vec4 tx = texture2D(map, vMapUv); diffuseColor.rgb *= tx.rgb * ${tone};
          ${lod ? 'vec2 px = fwidth(vMapUv) * 1024.; float mip = max(0., .5 * log2(max(dot(px, px) * .5, 1e-6))); diffuseColor.a = clamp((tx.a * (1. + mip * .16) - .42) / max(fwidth(tx.a), .0001) + .5, 0., 1.); if (diffuseColor.a < .04) discard;' : ''}`)
        .replace('#include <normal_fragment_begin>', 'float faceDirection = gl_FrontFacing ? 1. : -1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float rl = length(vRel), lit = mix(1., .34 + .66 * smoothstep(-.75, .55, dot(vRel / max(rl, .01), sunW)), smoothstep(3.4, 1.2, rl) * .55 + .45); reflectedLight.directDiffuse *= lit; reflectedLight.directSpecular *= lit * .8;`)
        .replace('#include <opaque_fragment>', `float thru = pow(max(dot(-normalize(vViewPosition), sunView), 0.), 3.); outgoingLight += diffuseColor.rgb * vec3(1.15, 1.08, .55) * sunCol * (thru * .75 + .10) * (.45 + .55 * lit);\n#include <opaque_fragment>`);
    }); return m;
  }
  function woodMat(range, was) {
    const m = keep(new THREE.MeshStandardMaterial({ map: was ? pack.barkW : pack.barkP, normalMap: was ? pack.barkWN : pack.barkPN, normalScale: new THREE.Vector2(1.5, 1.5), vertexColors: true, roughness: .95, envMapIntensity: 1.25 }));
    wrap(m, (q) => { Object.assign(q.uniforms, { wind, lodR: range }); q.vertexShader = 'uniform float wind; uniform vec4 lodR; varying vec2 vFade;\n' + q.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = instanceMatrix[3].xyz; float fd = distance(ip, cameraPosition) / length(instanceMatrix[1].xyz), ph = ip.x * .31 + ip.z * .17; vFade = vec2(smoothstep(lodR.x, lodR.y, fd), 1. - smoothstep(lodR.z, lodR.w, fd)); float sway = sin(wind * .8 + ph) * .012 * position.y * position.y * .06 * (.55 + .45 * sin(wind * .37 + ip.x * .02 - ip.z * .03)); transformed.x += sway; transformed.z += sway * .6;`);
      q.fragmentShader = `varying vec2 vFade; ${DITHER}\n` + q.fragmentShader.replace('#include <map_fragment>', 'float dz = ign(gl_FragCoord.xy); if (dz >= vFade.x || dz < 1. - vFade.y) discard;\n#include <map_fragment>\ndiffuseColor.rgb *= 2.8;'); }); return m;
  }
  const white = new THREE.Color(1, 1, 1);
  for (const n of names) { const tree = n.startsWith('bro'), small = !/^(phx|was)/.test(n), was = n.startsWith('was'), box = new THREE.Box3().setFromBufferAttribute(pack.geo[n + '_1_leaf'].attributes.position), wood = pack.geo[n + '_1_wood'], crown = tree ? box.max.y * .6 : wood ? new THREE.Box3().setFromBufferAttribute(wood.attributes.position).max.y - .2 : .3; kinds.set(n, { n, small, tree, box, list: [], crown, lods: [0, 1, 2].map((l) => { const range = rangeOf(); return { range, geo: pack.geo[`${n}_${l}_leaf`], wgeo: pack.geo[`${n}_${l}_wood`], mat: leafMat(range, crown, (wood && !tree) || n.startsWith('pad') ? l : l + 1, (cfg.tone?.[n.slice(0, 3)] ?? [1, 1, 1])[l].toFixed(3), tree ? .35 : 1), wmat: pack.geo[`${n}_${l}_wood`] ? woodMat(range, was) : null }; }) }); }
  const plant = (n, x, y, z, s, yaw, tint = white, lean = 0) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, yaw, lean * .6, 'YXZ')); kinds.get(n).list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)), x, y, z, s, c: tint.clone(), n }); };
  let casters = [];
  function finish() { for (const K of kinds.values()) for (const L of K.lods) { const mk = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, K.list.length)); m.setColorAt(0, white); m.count = 0; m.frustumCulled = false; m.receiveShadow = false; g.add(m); bin.push(m); return m; }; L.leaf = mk(L.geo, L.mat); L.wood = L.wmat ? mk(L.wgeo, L.wmat) : null; } casters = [...kinds.values()].filter((K) => !K.small).flatMap((K) => K.list.map((o) => ({ ...o, K }))); }

  // ---------- 木陰: 日の向きから見た影絵(木の種類ごとに1枚)を、近い木 MAX 本ぶん落とす ----------
  const tall = names.filter((n) => /^(phx|was)/.test(n)), rt = keep(new THREE.WebGLRenderTarget(CELL * tall.length, CELL, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false })), half = tall.map((n) => { const b = kinds.get(n).box; return Math.max(b.max.y / 2, b.max.x, -b.min.x) + .6; });
  const shade = { shT: { value: rt.texture }, shA: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, shB: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, shN: { value: 0 }, shK: { value: 1 }, shX: { value: new THREE.Vector3() }, shY: { value: new THREE.Vector3() }, shS: sunW };
  const SHADE = `uniform sampler2D shT; uniform vec4 shA[${MAX}], shB[${MAX}]; uniform int shN; uniform float shK; uniform vec3 shX, shY, shS;
    float palmShade(vec3 p){ float v = 1.; for (int i = 0; i < ${MAX}; i++) { if (i >= shN) break; vec3 r = (p - shA[i].xyz) / shA[i].w; r.y -= shB[i].z; vec2 q = vec2(dot(r, shX), dot(r, shY)) / shB[i].y; if (max(abs(q.x), abs(q.y)) > .985) continue; float far_ = max(0., -dot(r, shS)); v *= 1. - shB[i].w * textureLod(shT, vec2((shB[i].x + .5 + .5 * q.x) / ${tall.length}., .5 + .5 * q.y), clamp(log2(1. + far_ * .28), 0., 3.)).r; } return mix(1., v, shK); }
`;
  // 地面の材料に木陰を付ける。wrap の追加の処理の中で呼ぶ(vWp = 世界の位置が要る)
  const shadeInto = (q) => { Object.assign(q.uniforms, shade); q.fragmentShader = SHADE + q.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat ps = palmShade(vWp); reflectedLight.directDiffuse *= ps; reflectedLight.directSpecular *= ps;'); };
  const flat = keep(new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { map: { value: pack.leaves }, cut: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D map; uniform float cut; varying vec2 u; void main(){ if (cut > .5 && texture2D(map, u).a < .4) discard; gl_FragColor = vec4(1.); }' }));
  function bakeShade(from, strength) {
    sunW.value.copy(from); shade.shK.value = strength; if (!strength) return; const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -40, 40), s2 = new THREE.Scene(), old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.autoClear = false; const env = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    tall.forEach((n, i) => { const K = kinds.get(n), h = half[i], cy = K.box.max.y / 2; cam.left = cam.bottom = -h; cam.right = cam.top = h; cam.updateProjectionMatrix(); cam.position.set(0, cy, 0).addScaledVector(from, 1); cam.lookAt(0, cy, 0); cam.updateMatrixWorld(); if (!i) { shade.shX.value.setFromMatrixColumn(cam.matrixWorld, 0); shade.shY.value.setFromMatrixColumn(cam.matrixWorld, 1); } s2.clear(); for (const l of [K.lods[0].geo, K.lods[0].wgeo]) s2.add(new THREE.Mesh(l, l === K.lods[0].geo ? flat : flatW)); rt.viewport.set(i * CELL, 0, CELL, CELL); rt.scissor.set(i * CELL, 0, CELL, CELL); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(s2, cam); });
    rt.viewport.set(0, 0, CELL * tall.length, CELL); rt.scissor.set(0, 0, CELL * tall.length, CELL); rt.scissorTest = false; renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = env;
  }
  const flatW = keep(flat.clone()); flatW.uniforms.map.value = pack.leaves; flatW.uniforms.cut.value = 0;

  let lod = cfg.high, shadows = MAX; const dir = new THREE.Vector3(), tmpL = [];
  function sort(cam, focus, trees = true) {
    cam.getWorldDirection(dir);
    for (const K of kinds.values()) { if (K.tree && !trees) continue; const slack = 9, s = K.tree ? cfg.tree : K.small ? cfg.small : 1, a = lod[0] * s, b = lod[1] * s, reach = K.tree ? lod[3] : K.small ? lod[2] : 1e9, R = [[-1, -1, a * .86, a * 1.06], [a * .86, a * 1.06, b * .86, b * 1.06], [b * .86, b * 1.06, reach * .85, reach]], n = [0, 0, 0]; K.lods.forEach((L, k) => L.range.value.set(...R[k]));
      for (const o of K.list) { const dx = o.x - cam.position.x, dz = o.z - cam.position.z, dy = o.y - cam.position.y, d = Math.hypot(dx, dy, dz) / o.s; if (d > reach || (d > 16 && dx * dir.x + dy * dir.y + dz * dir.z < -.05 * d)) continue; for (let k = 0; k < 3; k++) { if (d < R[k][0] - slack || d > R[k][3] + slack) continue; const L = K.lods[k]; L.leaf.setMatrixAt(n[k], o.m); L.leaf.setColorAt(n[k], o.c); L.wood?.setMatrixAt(n[k], o.m); n[k]++; } }
      K.lods.forEach((L, k) => { for (const m of [L.leaf, L.wood]) if (m) { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = true; } L.leaf.instanceColor.needsUpdate = true; }); }
    // 木陰を落とす木: バイクとカメラの近くから
    tmpL.length = 0; for (const o of casters) { const d = Math.min(Math.hypot(o.x - focus.x, o.z - focus.z), Math.hypot(o.x - cam.position.x - dir.x * 18, o.z - cam.position.z - dir.z * 18)); if (d < 120) tmpL.push([d, o]); } tmpL.sort((a, b) => a[0] - b[0]); const cut = tmpL[shadows]?.[0] ?? 120; shade.shN.value = Math.min(shadows, tmpL.length);
    for (let i = 0; i < shade.shN.value; i++) { const [d, o] = tmpL[i], c = tall.indexOf(o.n); shade.shA.value[i].set(o.x, o.y, o.z, o.s); shade.shB.value[i].set(c, half[c], o.K.box.max.y / 2, clamp((cut - d) / (cut * .22))); }
  }
  return { plant, finish, sort, wind, sunView, sunCol, shadeInto, bakeShade, kinds, setCfg(v) { lod = v; }, setDetail(k) { lod = cfg[k]; shadows = cfg.shadows[k]; } };
}
