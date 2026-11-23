import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3, noise3, makeRng, smoothstep } from '../core/noise.js';
import { patchUnderwater } from '../core/patch.js';
import { branchTube } from './rocks.js';

// サンゴ(海水の水槽だけ)。脳サンゴ・枝サンゴ・テーブルサンゴを手続きで作り、1つのメッシュにまとめる。
// 値は scene.json の reef。夜はリーフ水槽の青いライトでサンゴがほのかに光る(uReefGlow)。

const col = (h) => new THREE.Color(h);

/** 脳サンゴ: 半球に、曲がりくねった溝を刻む。溝は暗く、山は明るい */
function brainCoral(def, S) {
  const ico = new THREE.IcosahedronGeometry(1, S.brainDetail);
  ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const geo = mergeVertices(ico);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const o = def.seed * 5.3;
  const ridgeC = col(def.color), grooveC = col(def.color).multiplyScalar(0.35).lerp(col('#3A2030'), 0.3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // 迷路のような溝: ノイズで強く歪めた縞
    const warp = fbm3(v.x * 1.6 + o, v.y * 1.6, v.z * 1.6 - o, 3) * 5.0;
    const s = Math.sin((v.x * 0.8 + v.z * 0.6) * S.brainFreq + warp);
    const ridge = Math.pow(Math.abs(s), 0.6);          // 山は広く、溝は細く
    const lump = fbm3(v.x * 0.9 - o, v.y * 0.9, v.z * 0.9, 2) * 0.12;
    v.multiplyScalar(1 + lump + ridge * S.brainDepth);
    if (v.y < 0) v.y *= 0.15;                           // 底は平ら
    v.y *= def.squash ?? 0.75;
    pos.setXYZ(i, v.x, v.y, v.z);
    c.lerpColors(grooveC, ridgeC, smoothstep(0.15, 0.7, ridge));
    c.multiplyScalar(0.85 + 0.25 * (noise3(v.x * 3 + o, v.y * 3, v.z * 3) * 0.5 + 0.5));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.scale(def.scale, def.scale, def.scale);
  return geo;
}

/** 枝サンゴ: 根元から上へ枝分かれ。先端は丸く、淡い色 */
function branchCoral(def, S, base) {
  const rng = makeRng(def.seed * 17 + 3);
  const geos = [];
  const style = {
    segPerUnit: S.branchSegPerUnit, grooves: 3, grooveDepth: 0.05,
    colors: { groove: def.base, wood: def.color, ridge: def.color, bleached: def.tip },
  };
  const tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const grow = (p0, dir, len, r, depth) => {
    const pts = [p0.clone()];
    let p = p0.clone(); const d = dir.clone();
    for (let s = 1; s <= 3; s++) {
      d.add(tmp.set(rng() - 0.5, 0.15, rng() - 0.5).multiplyScalar(0.35)).normalize();
      p = p.clone().addScaledVector(d, len / 3);
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    geos.push(branchTube(curve, r, style, def.seed * 7 + geos.length, 0.45));
    // 先端の丸いふくらみ
    const tip = new THREE.SphereGeometry(r * 0.62, 7, 5);
    tip.translate(p.x, p.y, p.z);
    const tc = col(def.tip);
    const tcol = new Float32Array(tip.attributes.position.count * 3);
    for (let i = 0; i < tcol.length; i += 3) { tcol[i] = tc.r; tcol[i + 1] = tc.g; tcol[i + 2] = tc.b; }
    tip.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    tip.deleteAttribute('uv');
    geos.push(tip);
    if (depth >= S.branchDepth) return;
    const n = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      const u = 0.45 + rng() * 0.45;
      const q = curve.getPointAt(u), t = curve.getTangentAt(u);
      const a = (k / n) * Math.PI * 2 + rng();
      const side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const nd = t.clone().multiplyScalar(0.6).addScaledVector(side, 0.55).addScaledVector(up, 0.35).normalize();
      grow(q, nd, len * (0.55 + rng() * 0.2), r * 0.72, depth + 1);
    }
  };
  for (let k = 0; k < def.trunks; k++) {
    const a = rng() * Math.PI * 2, rr = rng() * def.scale * 0.25;
    const p0 = base.clone().add(new THREE.Vector3(Math.cos(a) * rr, -0.1, Math.sin(a) * rr));
    const d = new THREE.Vector3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize();
    grow(p0, d, def.scale * (0.8 + rng() * 0.3), def.radius, 0);
  }
  return mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/** テーブルサンゴ: 細い脚の上に、平らに広がる皿を重ねる。縁は波打つ */
function tableCoral(def, S) {
  const geos = [];
  const rng = makeRng(def.seed * 29 + 1);
  const mk = (geo, hex, mul = 1) => {
    const c = col(hex).multiplyScalar(mul);
    const a = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    geo.deleteAttribute('uv');
    return geo.index ? geo.toNonIndexed() : geo;
  };
  const stalk = new THREE.CylinderGeometry(def.scale * 0.14, def.scale * 0.24, def.height, 12);
  stalk.translate(0, def.height / 2, 0);
  geos.push(mk(stalk, def.base));
  for (let k = 0; k < def.tiers; k++) {
    const R = def.scale * (1 - k * 0.3), y = def.height + k * def.scale * 0.22;
    const th = def.scale * 0.07;
    const prof = [[0, th * 1.2], [R * 0.7, th], [R * 0.97, th * 1.1], [R * 1.02, 0.0], [R * 0.85, -th * 0.9], [R * 0.3, -th * 1.4], [0.0, -th * 1.6]]
      .map(([x, yy]) => new THREE.Vector2(x, yy)).reverse();
    const g = new THREE.LatheGeometry(prof, S.tableSegments);
    const p = g.attributes.position;
    const o = rng() * 6;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z) / R, a = Math.atan2(z, x);
      // 縁は波打ち、外へ行くほど少し上へ反る
      p.setY(i, p.getY(i) + Math.sin(a * 7 + o) * 0.05 * r * r * def.scale + r * r * 0.08 * def.scale);
    }
    g.computeVertexNormals();
    g.translate(0, y, 0);
    geos.push(mk(g, k % 2 ? def.tip : def.color, 1));
  }
  return mergeGeometries(geos);
}

export function createReef(scene3d, cfg, uniforms, shaders, sandHeight) {
  const R = cfg.reef;
  if (!R) return { mesh: null, obstacles: [], glow: { value: 0 } };
  const S = R.style;
  const geos = [], obstacles = [];
  for (const def of R.corals) {
    const [x, z] = def.pos;
    const y = sandHeight(x, z) + (def.y ?? 0);
    const base = new THREE.Vector3(0, 0, 0);
    let g;
    if (def.type === 'brain') g = brainCoral(def, S);
    else if (def.type === 'branch') g = branchCoral(def, S, base);
    else if (def.type === 'table') g = tableCoral(def, S);
    else continue;
    if (g.index) g = g.toNonIndexed();
    g.rotateY(def.rotate ?? 0);
    g.translate(x, y, z);
    geos.push(g);
    const h = def.type === 'table' ? def.height : def.scale * (def.type === 'branch' ? 1.4 : 0.8);
    obstacles.push({ center: new THREE.Vector3(x, y + h * 0.4, z), radius: def.scale * (def.type === 'table' ? 1.05 : 0.9), height: h });
  }
  const glow = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: S.roughness, metalness: 0 });
  patchUnderwater(mat, {
    shared: uniforms, shaders, key: 'reef', uniforms: { uReefGlow: glow },
    fragment: [
      { at: '#include <common>', code: 'uniform float uReefGlow;', mode: 'after' },
      // 蛍光: サンゴ自身の色で、夜の青い光の中でほのかに光る
      { at: '#include <emissivemap_fragment>', code: 'totalEmissiveRadiance += vColor.rgb * vColor.rgb * uReefGlow;', mode: 'after' },
    ],
  });
  const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
  mesh.name = 'reef';
  mesh.castShadow = mesh.receiveShadow = true;
  scene3d.add(mesh);
  return { mesh, obstacles, glow };
}
