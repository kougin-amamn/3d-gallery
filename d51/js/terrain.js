// 地形: 線路の通る谷と、奥へせり上がる山。森・岩・草を斜面と高さで塗り分ける
// 電柱・路肩・草の模様は走行に合わせて流れる(遠くの山は動かさない)
import * as THREE from 'three';
import { bakeMerge } from './merge.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SPECIES, layoutStreetTrees, foliageCards, foliagePixels, barkPixels, woodMesh } from './treeShapes.js';

// ---------- 雑音(決まった結果が出る値ノイズ) ----------
const fract = (v) => v - Math.floor(v);
const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}
// 周期 P で繰り返す値ノイズ(テクスチャの継ぎ目をなくす)
function vnoiseP(x, y, P) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, m = (v) => ((v % P) + P) % P;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(m(ix), m(iy)), b = hash(m(ix + 1), m(iy)), c = hash(m(ix), m(iy + 1)), d = hash(m(ix + 1), m(iy + 1));
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}
function fbmP(x, y, oct, P) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoiseP(x * f, y * f, P * f); n += a; a *= 0.5; f *= 2; } return s / n; }
function fbm(x, y, oct) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }
function ridged(x, y, oct) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(2 * vnoise(x * f + 3.1, y * f + 1.7) - 1); s += a * v * v; n += a; a *= 0.5; f *= 2.1; } return s / n; }

// 高さ(m)。z>0 側(初期の視点の奥)は山が近く、z<0 側はなだらか
// 谷の幅は場所で変わり、両端も山で閉じる。奥ほど高い山が重なり、山塊ごとに高さが違う
export function heightAt(x, z, T) {
  const vh = T.valleyHalf + T.valleyVar * fbm(x * 0.004 + 9, Math.sign(z) * 3 + 1, 2);
  let dz = z > 0 ? z : -z * T.nearSideStretch;
  dz = Math.max(dz, (Math.abs(x - T.centerX) - T.valleyLength) * T.endSlope);
  const rise = Math.pow(sstep(vh, T.riseEnd, dz), 1.1);
  const massif = 0.55 + 0.9 * fbm(x * 0.0016 + 4, z * 0.0011 + 1, 3);
  const r = ridged(x * 0.0035 + 11, z * 0.0035 + 7, 5), f = fbm(x * 0.0042 + 5, z * 0.0042 + 2, 4);
  const big = (T.baseHeight + T.peakHeight * (0.7 * Math.pow(r, 1.4) + 0.3 * f) * massif) * rise + T.farBoost * sstep(280, 850, dz) * massif;
  const small = (fbm(x * 0.03, z * 0.03, 3) - 0.5) * T.smallBumps * sstep(14, 45, dz);
  return T.floorY + big + small;
}

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// 草の細かな模様(明るさの揺らぎ + 葉の筋)。色は頂点色が決め、これは掛け合わせる明るさ
function grassTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  const img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = 0.55 * fbmP(x / 64, y / 64, 4, 8) + 0.45 * fbmP(x / 8, y / 8, 2, 64);   // 周期をそろえて継ぎ目なし
    const v = 150 + 95 * n + (hash(x, y) - 0.5) * 40;
    const i = (y * size + x) * 4; d[i] = v * 0.94; d[i + 1] = v; d[i + 2] = v * 0.82; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const r = rng(4);
  for (let k = 0; k < 9000; k++) {   // 短い葉の筋(明・暗)
    const x = r() * size, y = r() * size, a = -Math.PI / 2 + (r() - 0.5) * 0.9, l = 3 + r() * 7;
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,235,0.25)' : 'rgba(40,50,20,0.25)'; g.lineWidth = 1;
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function gravelTexture(size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const r = rng(8);
  g.fillStyle = '#7a7266'; g.fillRect(0, 0, size, size);
  for (let k = 0; k < 2600; k++) {
    const x = r() * size, y = r() * size, s = 1 + r() * 3.5, v = 70 + r() * 110;
    g.fillStyle = `rgb(${v + 8},${v + 2},${v - 8})`;
    for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) { g.beginPath(); g.ellipse(x + ox, y + oy, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// 画素の配列(treeShapes.js が計算で作る)を three.js の絵にする
function pixelTexture(pix, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); const img = g.createImageData(w, h); img.data.set(pix); g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function plain(g) { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }

// 骨組み(treeShapes.js)から three.js の形を作る: 木の部分(幹・枝)と葉の板
const UP = new THREE.Vector3(0, 1, 0);
function speciesGeo(shape, seed, density, lite = false) {
  const w = woodMesh(shape, lite), wood = new THREE.BufferGeometry();
  wood.setAttribute('position', new THREE.BufferAttribute(w.pos, 3)); wood.setAttribute('normal', new THREE.BufferAttribute(w.nrm, 3));
  wood.setAttribute('uv', new THREE.BufferAttribute(w.uv, 2)); wood.setAttribute('color', new THREE.BufferAttribute(w.col, 3));
  const c = foliageCards(shape, seed, lite ? density * 0.45 : density, lite ? 1.35 : 1);   // 遠くは板を半分に、その分大きく
  let leaf = null;
  if (c.pos.length) {
    leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.BufferAttribute(c.pos, 3)); leaf.setAttribute('normal', new THREE.BufferAttribute(c.nrm, 3));
    leaf.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2)); leaf.setAttribute('color', new THREE.BufferAttribute(c.col, 3));
  }
  return { wood, leaf, deciduous: shape.deciduous, foliage: shape.foliage, bark: shape.bark };
}

export class Terrain {
  constructor(T) {
    this.T = T; this.group = new THREE.Group(); this.group.name = 'terrain';
    const C = Object.fromEntries(Object.entries(T.colors).map(([k, v]) => [k, new THREE.Color(v)]));
    // 地形の網
    const S = T.size, N = T.segments;
    const geo = new THREE.PlaneGeometry(S, S, N, N); geo.rotateX(-Math.PI / 2); geo.translate(T.centerX, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i), T));
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal, col = new Float32Array(pos.count * 3), c = new THREE.Color(), c2 = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), slope = 1 - nrm.getY(i);
      const dz = z > 0 ? z : -z * T.nearSideStretch, h = y - T.floorY;
      const patch = fbm(x * 0.02 + 40, z * 0.02 + 9, 3);
      c.copy(C.grass).lerp(C.dryGrass, sstep(0.45, 0.7, patch));                                  // 草地(まだら)
      const forest = sstep(T.forestStart, T.forestStart + 40, dz) * sstep(0.25, 0.45, fbm(x * 0.008, z * 0.008, 3) + 0.25);
      c2.copy(C.forest).lerp(C.forestLight, fbm(x * 0.05 + 3, z * 0.05, 2));
      c.lerp(c2, forest);                                                                           // 森
      c.lerp(C.rock, sstep(0.5, 0.75, slope) * sstep(40, 110, h));                                  // 急で高い所は岩肌
      c.multiplyScalar(0.9 + 0.2 * hash(Math.round(x), Math.round(z)));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.grass = grassTexture(); this.grass.repeat.set(S / T.grassTile, S / T.grassTile);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.grass, roughness: 0.95, metalness: 0 });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.receiveShadow = true; this.mesh.name = 'terrainMesh';
    this.group.add(this.mesh);

    // 砂利の路肩(線路の両側)
    this.gravel = gravelTexture(); this.gravel.repeat.set(T.shoulderLength / 2.5, T.shoulderWidth / 2.5);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(T.shoulderLength, T.shoulderWidth).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: this.gravel, roughness: 1, metalness: 0 }));
    sh.position.set(-10, T.floorY + 0.015, 0); sh.receiveShadow = true; sh.name = 'shoulder'; this.group.add(sh); this.shoulder = sh;

    // 電柱と電線(線路の左右)
    this.poles = new THREE.Group(); this.poles.name = 'poles'; this.group.add(this.poles);
    const poleMat = new THREE.MeshStandardMaterial({ color: T.colors.pole, roughness: 0.85, metalness: 0 });
    const poleG = new THREE.CylinderGeometry(0.12, 0.17, T.poleHeight, 10); poleG.translate(0, T.poleHeight / 2, 0);
    const armG = new THREE.BoxGeometry(0.1, 0.1, 1.5); armG.translate(0, T.poleHeight - 0.5, 0);
    const insG = new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8); const insMat = new THREE.MeshStandardMaterial({ color: '#d9d6cc', roughness: 0.4 });
    // カメラのすぐ前に来た電柱は、網目状に抜いて透かす(視点を回したときに画面をふさがない)
    const fadeNear = (m) => {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uFadeNear = { value: T.poleFadeNear ?? 0 };
        sh.vertexShader = 'varying vec3 vPWorld;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vPWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = 'varying vec3 vPWorld; uniform float uFadeNear;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (uFadeNear > 0.0) {
            float keep = smoothstep(uFadeNear * 0.35, uFadeNear, distance(vPWorld, cameraPosition));
            float th = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (th > keep) discard;
          }`);
      };
      m.customProgramCacheKey = () => 'poleFade';
    };
    fadeNear(poleMat); fadeNear(insMat);
    const P = T.poleSpacing, xs = []; for (let x = T.poleRange[0]; x <= T.poleRange[1]; x += P) xs.push(x);
    const wireZ = [-0.6, 0, 0.6];
    const wireMat = new THREE.LineBasicMaterial({ color: T.colors.wire });
    for (const pz of [T.poleZ, -T.poleZ]) {
      for (const x of xs) {
        const p = new THREE.Mesh(poleG, poleMat); p.position.set(x, T.floorY, pz);
        const a = new THREE.Mesh(armG, poleMat); a.position.copy(p.position);
        this.poles.add(p, a);
        for (const wz of wireZ) { const ins = new THREE.Mesh(insG, insMat); ins.position.set(x, T.floorY + T.poleHeight - 0.37, pz + wz); this.poles.add(ins); }
      }
      for (const wz of wireZ) {
        const pts = [];
        for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < 12; k++) {
          const t = k / 12, x = xs[i] + (xs[i + 1] - xs[i]) * t;
          pts.push(new THREE.Vector3(x, T.floorY + T.poleHeight - 0.45 - T.wireSag * 4 * t * (1 - t), pz + wz));
        }
        pts.push(new THREE.Vector3(xs[xs.length - 1], T.floorY + T.poleHeight - 0.45, pz + wz));
        this.poles.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
      }
    }
    bakeMerge(this.poles, { castShadow: true, receiveShadow: false });   // 電柱をまとめて描画命令を減らす

    // 街路樹(線路の両脇、近くだけ)。間隔は不規則、5種類。葉は「葉の絵の板」を重ねて作る。走行で流れ、葉は風で揺れる
    const S2 = T.streetTrees;
    this.wind = { value: 0 }; this.sunView = { value: new THREE.Vector3(0, 1, 0) }; this.sunCol = { value: new THREE.Color(0, 0, 0) };
    const leafTex = { broad: pixelTexture(foliagePixels('broad'), 256, 256), needle: pixelTexture(foliagePixels('needle'), 256, 256) };
    const barkTex = {}; for (const k of ['plates', 'vertical', 'horizontal', 'smooth']) barkTex[k] = pixelTexture(barkPixels(k), 64, 256);
    const mkLeafMat = (kind) => {
      const m = new THREE.MeshStandardMaterial({ map: leafTex[kind], alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8, metalness: 0 });
      m.onBeforeCompile = (sh2) => {
        sh2.uniforms.uWind = this.wind; sh2.uniforms.uSunView = this.sunView; sh2.uniforms.uSunCol = this.sunCol;
        // 風: 1倍・2倍・5倍の3つの波を 0.5・0.3・0.2 で重ねる(EZ-Tree と同じ考え方)。高い所・枝先ほど大きく
        sh2.vertexShader = 'uniform float uWind;\n' + sh2.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;
          float k = max(position.y - 0.25, 0.0) + length(position.xz) * 0.5;
          float w = uWind * 1.2;
          float sway = 0.5 * sin(w + ph) + 0.3 * sin(w * 2.0 + ph * 1.7) + 0.2 * sin(w * 5.0 + ph * 3.1 + position.x * 11.0 + position.z * 7.0);
          transformed.x += sway * 0.035 * k;
          transformed.z += (0.5 * cos(w * 0.9 + ph) + 0.2 * sin(w * 4.3 + position.y * 9.0)) * 0.025 * k;
          transformed.y += 0.2 * sin(w * 5.3 + position.x * 13.0) * 0.012 * k;`);
        // 逆光: 太陽を背にした葉は光が透けて明るく見える
        sh2.fragmentShader = 'uniform vec3 uSunView; uniform vec3 uSunCol;\n' + sh2.fragmentShader.replace('#include <opaque_fragment>', `{
            float back = pow(max(dot(-normalize(vViewPosition), uSunView), 0.0), 4.0);
            outgoingLight += diffuseColor.rgb * uSunCol * back;
          }
          #include <opaque_fragment>`);
        // 両面の板でも裏側を暗くしない(法線は木の外向きにそろえてある)
        sh2.fragmentShader = sh2.fragmentShader.replace('#include <normal_fragment_begin>', `float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
          vec3 normal = normalize( vNormal );
          vec3 nonPerturbedNormal = normal;`);
      };
      m.customProgramCacheKey = () => 'leafCards_' + kind;
      return m;
    };
    const leafMats = { broad: mkLeafMat('broad'), needle: mkLeafMat('needle') };
    // 並びを2組作る(通常 と 桜の多い春)。形と材質は共有し、季節で表示を切り替える
    this.street = new THREE.Group(); this.street.name = 'streetTrees'; this.group.add(this.street);
    const geoCache = {}, barkMats = {};
    const getGeo = (name, lite) => (geoCache[name + (lite ? '_lite' : '')] ??= speciesGeo(SPECIES[name](S2.seed * 7 + name.length), name.length, S2.cardDensity, lite));
    // 樹皮: 模様で凹凸の陰影(bump)も付け、頂点の色(根元の湿り気・苔)を掛ける
    const getBark = (name, geo) => (barkMats[name] ??= new THREE.MeshStandardMaterial({ map: barkTex[geo.bark], bumpMap: barkTex[geo.bark], bumpScale: 3, vertexColors: true, color: T.colors.barkBy[name], roughness: 0.95, metalness: 0 }));
    const q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    // 木の種類ごとに「細かい形」と「軽い形」の2つを持ち、カメラからの距離で振り分ける(updateLod)
    const buildSet = (weights, seed) => {
      const S3 = { ...S2, species: S2.species.map((sp) => ({ ...sp, weight: weights?.[sp.name] ?? sp.weight })) };
      const layout = layoutStreetTrees(S3, seed), group = new THREE.Group(), species = {};
      for (const sp of S3.species) {
        const list = layout.filter((t2) => t2.species === sp.name); if (!list.length) continue;
        const n = list.length * 3, lods = {};
        for (const lod of ['full', 'lite']) {
          const geo = getGeo(sp.name, lod === 'lite'), barkMat = getBark(sp.name, geo);
          const wood = new THREE.InstancedMesh(geo.wood, barkMat, n), leaf = geo.leaf ? new THREE.InstancedMesh(geo.leaf, leafMats[geo.foliage], n) : null;
          for (const o of [wood, leaf]) if (o) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = true; o.name = sp.name + '_' + lod; o.count = 0; group.add(o); }
          if (leaf) leaf.setColorAt(0, new THREE.Color(1, 1, 1));   // 色の配列を最初から用意しておく
          lods[lod] = { wood, leaf, deciduous: geo.deciduous };
        }
        const mats = [], xs = [], zs = [], tints = [], colors = [];
        for (const t2 of list) for (const off of [-S2.tile, 0, S2.tile]) {
          const h = sp.height[0] + t2.size * (sp.height[1] - sp.height[0]), x = t2.x + off + S2.shift;
          q.setFromAxisAngle(UP, t2.rot); ps.set(x, T.floorY - 0.05, t2.z); sc.set(h, h, h);
          mats.push(new THREE.Matrix4().compose(ps, q, sc)); xs.push(x); zs.push(t2.z); tints.push(t2.tint); colors.push(new THREE.Color(1, 1, 1));
        }
        species[sp.name] = { lods, mats, xs, zs, tints, colors, deciduous: lods.full.deciduous, leafOn: true };
      }
      this.street.add(group); return { group, species, count: layout.length };
    };
    this.sets = { normal: buildSet(null, S2.seed), cherry: buildSet(S2.springWeights, S2.springSeed) };
    this.sets.cherry.group.visible = false; this.species = this.sets.normal.species;
    this.lodDist = 60; this.lodDirty = true;
    this.leafTex = [...Object.values(leafTex), ...Object.values(barkTex)];
    const leafMat = leafMats.broad; this.extraMats = [leafMats.needle, ...Object.values(barkMats)];


    // 季節: 地形の色(若葉・紅葉・雪)をシェーダーで変える。雪は平らな所ほど積もる
    this.season = { tint: { value: new THREE.Color(1, 1, 1) }, autumn: { value: 0 }, snow: { value: 0 }, slope: { value: new THREE.Vector2(0.72, 0.92) } };
    this.mat.onBeforeCompile = (sh3) => {
      sh3.uniforms.uTint = this.season.tint; sh3.uniforms.uAutumn = this.season.autumn; sh3.uniforms.uSnow = this.season.snow; sh3.uniforms.uSlope = this.season.slope;
      const GP = T.groundPatches ?? { scale: [9, 38], amount: 0, dry: 0 };
      sh3.uniforms.uPatch = { value: new THREE.Vector4(GP.scale[0], GP.scale[1], GP.amount, GP.dry) };
      sh3.uniforms.uDry = { value: new THREE.Color(T.colors.dryGrass) };
      sh3.vertexShader = 'varying vec2 vGXZ;\n' + sh3.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vGXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh3.fragmentShader = `varying vec2 vGXZ; uniform vec4 uPatch; uniform vec3 uDry;
        float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float pNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(pHash(i), pHash(i + vec2(1, 0)), f.x), mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), f.x), f.y); }
        ` + 'uniform vec3 uTint; uniform float uAutumn; uniform float uSnow; uniform vec2 uSlope;\n' + sh3.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // 草の濃淡: 小さな斑で明暗、大きな斑で枯れ草色が混ざる(一色の平らな地面に見えないように)
          float pa = pNoise(vGXZ / uPatch.x), pb = pNoise(vGXZ / uPatch.y + 7.3);
          diffuseColor.rgb *= 1.0 + (pa - 0.5) * 2.0 * uPatch.z;
          diffuseColor.rgb = mix(diffuseColor.rgb, uDry * (0.8 + 0.4 * pa), smoothstep(0.55, 0.85, pb) * uPatch.w);
          diffuseColor.rgb *= uTint;
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum * 2.0, lum * 1.05, lum * 0.4), uAutumn);   // 紅葉・枯れ色
          vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float flatness = smoothstep(uSlope.x, uSlope.y, dot(normal, upV));   // この傾きより平らな所に積もる
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), uSnow * flatness);   // 雪
        }`);
    };
    this.mat.customProgramCacheKey = () => 'terrainSeason';
    this.mats = [this.mat, poleMat, insMat, wireMat, sh.material, leafMat, ...this.extraMats];
    this.shoulderMat = sh.material;
  }

  // 季節を当てる: 葉の色・落葉(冬は枝だけ)・常緑樹への雪・地形と路肩の色
  setSeason(s) {
    this.season.tint.value.setRGB(...s.tint); this.season.autumn.value = s.autumn; this.season.snow.value = s.snow;
    if (s.snowSlope) this.season.slope.value.set(...s.snowSlope);
    this.shoulderMat.color.set('#ffffff').lerp(new THREE.Color('#eef1f6'), Math.min(1, s.snow) * 0.9);
    // 春は桜の多い並びに切り替える
    const key = s.cherryRich ? 'cherry' : 'normal';
    for (const [k, set] of Object.entries(this.sets)) set.group.visible = k === key;
    this.species = this.sets[key].species;
    const snowC = new THREE.Color('#e8ecf2');
    for (const [name, sp] of Object.entries(this.species)) {
      sp.leafOn = !(sp.deciduous && s.bare);          // 冬の落葉樹は枝だけ
      if (!sp.leafOn || !s.leaf[name]) continue;
      sp.tints.forEach((k, i) => {
        const c = sp.colors[i].set(s.leaf[name]).multiplyScalar(k);
        if (!sp.deciduous && s.evergreenSnow) c.lerp(snowC, s.evergreenSnow);
      });
    }
    this.lodDirty = true;
  }

  // カメラから dist m 以内の木は細かい形、それより遠い木は軽い形で描く(数フレームおきに呼ぶ)
  updateLod(camPos, dist) {
    if (dist !== this.lodDist) { this.lodDist = dist; this.lodDirty = true; }
    const ox = this.street.position.x;
    for (const sp of Object.values(this.species)) {
      const F = sp.lods.full, L = sp.lods.lite; let nf = 0, nl = 0;
      for (let i = 0; i < sp.mats.length; i++) {
        const dx = sp.xs[i] + ox - camPos.x, dz = sp.zs[i] - camPos.z, near = dx * dx + dz * dz < dist * dist;
        const T2 = near ? F : L, k = near ? nf++ : nl++;
        T2.wood.setMatrixAt(k, sp.mats[i]);
        if (T2.leaf) { T2.leaf.setMatrixAt(k, sp.mats[i]); T2.leaf.setColorAt(k, sp.colors[i]); }
      }
      for (const [o, n] of [[F, nf], [L, nl]]) {
        o.wood.count = n; o.wood.instanceMatrix.needsUpdate = true;
        if (o.leaf) { o.leaf.count = n; o.leaf.visible = sp.leafOn; o.leaf.instanceMatrix.needsUpdate = true; if (o.leaf.instanceColor) o.leaf.instanceColor.needsUpdate = true; }
      }
    }
    this.lodDirty = false;
  }

  // 風の時間と、逆光の計算に使う太陽(見ている向きの座標に直す)
  tick(t, camera, sunDir, sunColor) {
    this.wind.value = t;
    if (camera && sunDir) { this.sunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse); this.sunCol.value.copy(sunColor); }
  }

  // 走った距離に合わせて、近くのものを流す
  scroll(dist) {
    const T = this.T;
    this.poles.position.x = -(dist % T.poleSpacing);
    this.street.position.x = -(dist % T.streetTrees.tile);
    this.gravel.offset.x = (dist / 2.5) % 1;
    this.grass.offset.x = (dist / T.grassTile) % 1;
  }

  triangles() { let n = 0; this.group.traverse((o) => { if (o.isMesh) { const g = o.geometry, c = (g.index ? g.index.count : g.attributes.position.count) / 3; n += c * (o.isInstancedMesh ? o.count : 1); } }); return Math.round(n); }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); });
    for (const m of this.mats) m.dispose();
    this.grass.dispose(); this.gravel.dispose(); for (const x of this.leafTex) x.dispose();
  }
}
