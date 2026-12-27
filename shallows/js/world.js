// 景色: 下から見た水面、背景の水、砂地、岩、海草(設計書 2.2, 3)
import * as THREE from 'three';
import * as SH from './shaders.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ---- 小さなノイズ(座標から決まる値) ----
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, y, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
export function fbm(x, y, s = 0, o = 4) { let v = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { v += a * vnoise(x * f, y * f, s + i * 17); f *= 2.03; a *= 0.5; } return v; }
const col = (hex) => new THREE.Color(hex);

export function createWorld(U, cfg) {
  const group = new THREE.Group();
  const T = cfg.terrain, W = cfg.water;

  // ---- 砂地の高さ ----
  const heightAt = (x, z) => (fbm(x * T.duneScale, z * T.duneScale, T.seed) - 0.5) * 2 * T.dune
    + (fbm(x * 0.4, z * 0.4, T.seed + 5, 2) - 0.5) * 0.06 + x * T.slope[0] - z * T.slope[1];
  // 海草の茂みの濃さ(0〜1)
  const grassAt = (x, z) => {
    let d = 0;
    for (const p of cfg.seagrass.patches) {
      const r = Math.hypot(x - p.at[0], z - p.at[1]) / p.r;
      const edge = 1 - r + (fbm(x * 0.7, z * 0.7, 31) - 0.5) * 0.9;
      d = Math.max(d, THREE.MathUtils.smoothstep(edge, 0.0, 0.35));
    }
    return d;
  };

  // ---- 水面 ----
  const surfGeo = new THREE.PlaneGeometry(W.surfaceSize, W.surfaceSize, 180, 180);
  surfGeo.rotateX(Math.PI / 2);   // 法線が下向き(下から見る)
  const surfMat = new THREE.ShaderMaterial({ vertexShader: SH.surfVert, fragmentShader: SH.surfFrag, uniforms: U, side: THREE.DoubleSide });
  const surface = new THREE.Mesh(surfGeo, surfMat);
  surface.position.y = W.surfaceY; surface.frustumCulled = false;
  group.add(surface);

  // ---- 背景 ----
  const bg = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.ShaderMaterial({ vertexShader: SH.bgVert, fragmentShader: SH.bgFrag, uniforms: U, side: THREE.BackSide, depthWrite: false }));
  bg.renderOrder = -1; bg.frustumCulled = false;
  group.add(bg);

  // ---- 砂地: 中心ほど細かく ----
  const tg = new THREE.PlaneGeometry(1, 1, T.segments, T.segments);
  tg.rotateX(-Math.PI / 2);
  const pos = tg.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const rocks = [];
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2, v = pos.getZ(i) * 2;                       // -1〜1
    const warp = (a) => Math.sign(a) * Math.pow(Math.abs(a), 1.8);       // 中心を密に
    const x = warp(u) * T.size / 2, z = warp(v) * T.size / 2;
    pos.setXYZ(i, x, heightAt(x, z), z);
  }
  tg.computeVertexNormals();

  // ---- 岩: ノイズで崩した多面体 ----
  const r = rng(T.seed * 13 + 1);
  const rockGeos = [];
  const rockCol = col(cfg.rocks.color), algae = col(cfg.rocks.algae);
  for (const cl of cfg.rocks.clusters) {
    for (let k = 0; k < cl.count; k++) {
      const s = cl.size[0] + (cl.size[1] - cl.size[0]) * Math.pow(r(), 1.5) * (k === 0 ? 1 : 0.7);
      const ang = r() * Math.PI * 2, dist = k === 0 ? 0 : (0.6 + r() * 0.9) * s * 1.4;
      const x = cl.at[0] + Math.cos(ang) * dist, z = cl.at[2] + Math.sin(ang) * dist;
      let g = new THREE.IcosahedronGeometry(1, 4);
      g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
      const p = g.getAttribute('position'), seed = Math.floor(r() * 1000);
      const sx = 1 + r() * 0.5, sy = 0.55 + r() * 0.35, sz = 0.8 + r() * 0.5;
      const cs = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i);
        const n = fbm(v.x * 1.4 + seed, v.y * 1.4 + v.z * 1.1, seed, 5);
        const flat = v.y > 0.55 ? 1 - (v.y - 0.55) * 0.5 : 1;            // 上を少し平らに
        v.multiplyScalar((0.72 + n * 0.62) * flat);
        v.set(v.x * sx, v.y * sy, v.z * sz).multiplyScalar(s);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      const nr = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        const patch = THREE.MathUtils.smoothstep(vnoise(p.getX(i) * 2.2, p.getZ(i) * 2.2 + p.getY(i), seed), 0.45, 0.75);
        const up = THREE.MathUtils.smoothstep(nr.getY(i), 0.55, 0.95) * patch;
        const c = rockCol.clone().lerp(algae, up * 0.7).multiplyScalar(0.85 + vnoise(p.getX(i) * 6, p.getY(i) * 6, seed + 3) * 0.3);
        cs.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
      const y = heightAt(x, z) - s * sy * 0.28;
      g.rotateY(r() * Math.PI * 2);
      g.translate(x, y, z);
      rockGeos.push(g);
      rocks.push({ x, z, r: s * Math.max(sx, sz), top: y + s * sy * 0.9 });
    }
  }
  const rockMesh = new THREE.Mesh(mergeGeos(rockGeos), new THREE.ShaderMaterial({ vertexShader: SH.rockVert, fragmentShader: SH.rockFrag, uniforms: U }));
  group.add(rockMesh);

  // 砂の色(r: 暗さ、g: 物の根元の陰)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let occ = 0;
    for (const k of rocks) { const d = Math.hypot(x - k.x, z - k.z) / k.r; occ = Math.max(occ, THREE.MathUtils.smoothstep(1.7 - d, 0, 0.9) * 0.9); }
    const gr = grassAt(x, z);
    colors[i * 3] = gr * 0.55 + (fbm(x * 0.15, z * 0.15, 77) - 0.5) * 0.5 + 0.15;
    colors[i * 3 + 1] = Math.max(occ, gr * 0.45);
    colors[i * 3 + 2] = 0;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sandU = { ...U, uSand: { value: col(T.sand) }, uSandDark: { value: col(T.sandDark) }, uRipL: { value: T.rippleLength }, uRipA: { value: T.rippleAmp } };
  const sand = new THREE.Mesh(tg, new THREE.ShaderMaterial({ vertexShader: SH.sandVert, fragmentShader: SH.sandFrag, uniforms: sandU, extensions: { derivatives: true } }));
  group.add(sand);

  // ---- 海草 ----
  const G = cfg.seagrass;
  const maxBlades = 4500;
  const blade = new THREE.PlaneGeometry(1, 1, 1, 6); blade.translate(0, 0.5, 0);
  const bg2 = new THREE.InstancedBufferGeometry();
  bg2.index = blade.index; bg2.setAttribute('position', blade.getAttribute('position')); bg2.setAttribute('uv', blade.getAttribute('uv'));
  const a1 = new Float32Array(maxBlades * 4), a2 = new Float32Array(maxBlades * 4);
  const rg = rng(T.seed * 7 + 3);
  let n = 0, guard = 0;
  // 茂みの濃さに合わせて、ばらばらの順に置く(数を減らしても全体に散る)
  while (n < maxBlades && guard++ < 400000) {
    const p = G.patches[Math.floor(rg() * G.patches.length)];
    const ang = rg() * Math.PI * 2, rr = Math.sqrt(rg()) * p.r * 1.25;
    const x = p.at[0] + Math.cos(ang) * rr, z = p.at[1] + Math.sin(ang) * rr;
    const d = grassAt(x, z);
    if (rg() > d) continue;
    if (rocks.some((k) => Math.hypot(x - k.x, z - k.z) < k.r * 0.8)) continue;
    const h = (G.height[0] + (G.height[1] - G.height[0]) * Math.pow(rg(), 1.3)) * (0.55 + 0.45 * d);
    a1.set([x, z, h, G.width[0] + (G.width[1] - G.width[0]) * rg()], n * 4);
    a2.set([heightAt(x, z) - 0.02, rg() * Math.PI, rg() * 6.28, rg()], n * 4);
    n++;
  }
  bg2.setAttribute('aBlade', new THREE.InstancedBufferAttribute(a1, 4));
  bg2.setAttribute('aBlade2', new THREE.InstancedBufferAttribute(a2, 4));
  bg2.instanceCount = n;
  const grassU = { ...U, uGrass: { value: col(G.color) }, uTip: { value: col(G.tip) }, uSway: { value: G.sway }, uCurrent: { value: new THREE.Vector2(...G.current) } };
  const grass = new THREE.Mesh(bg2, new THREE.ShaderMaterial({ vertexShader: SH.grassVert, fragmentShader: SH.grassFrag, uniforms: grassU, side: THREE.DoubleSide }));
  grass.frustumCulled = false;
  group.add(grass);

  return {
    group, heightAt, rocks, surface,
    setGrassCount(c) { bg2.instanceCount = Math.min(n, c); },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); },
  };
}

function mergeGeos(list) {
  let vc = 0, ic = 0;
  for (const g of list) { vc += g.getAttribute('position').count; ic += g.index.count; }
  const P = new Float32Array(vc * 3), N = new Float32Array(vc * 3), C = new Float32Array(vc * 3), I = new Uint32Array(ic);
  let vo = 0, io = 0;
  for (const g of list) {
    P.set(g.getAttribute('position').array, vo * 3); N.set(g.getAttribute('normal').array, vo * 3); C.set(g.getAttribute('color').array, vo * 3);
    const idx = g.index.array; for (let i = 0; i < idx.length; i++) I[io + i] = idx[i] + vo;
    vo += g.getAttribute('position').count; io += idx.length; g.dispose();
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.BufferAttribute(N, 3)); m.setAttribute('color', new THREE.BufferAttribute(C, 3));
  m.setIndex(new THREE.BufferAttribute(I, 1));
  return m;
}
