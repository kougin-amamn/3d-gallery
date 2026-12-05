import * as THREE from 'three';
import { makeRng, fbm2 } from '../core/noise.js';
import { patchUnderwater } from '../core/patch.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 葉の形(高さ1、根元が原点)。種類ごとに幅と輪郭を変える。
const BLADE = {
  ribbon: { width: 0.13, segs: 10, outline: (t) => 1 - Math.pow(t, 8), cup: 0.02, height: [3.2, 7.8], flex: [0.55, 1.1], arch: [0.2, 0.9], twist: [-1.2, 1.2] },
  sword:  { width: 0.36, segs: 8, outline: (t) => Math.sin(Math.PI * (0.12 + 0.88 * t)) * (1 - t * 0.2), cup: 0.05, height: [1.4, 2.6], flex: [0.12, 0.25], arch: [0.4, 1.1], twist: [-0.5, 0.5] },
  // 赤い有茎草(ロタラなど): 細い茎に小さな葉が段々に付き、先端ほど赤い
  stem:   { width: 0.03, segs: 20, outline: () => 1, cup: 0.0, height: [2.0, 3.6], flex: [0.1, 0.22], arch: [0.05, 0.25], twist: [-0.3, 0.3], stem: true },
  // イソギンチャクの触手: 太く短く、先が丸い。筒に近い断面(cup 大)を束ねて1株にする
  tentacle: { tube: true, radial: 4, width: 0.085, segs: 4, cup: 0, height: [0.3, 0.52], flex: [0.18, 0.3], arch: [0.05, 0.2], twist: [-0.2, 0.2], tuft: 9, tilt: 0.45 },
  // 緑の有茎草(ロタラ類)の茎1本。高さ1に対して、葉の長さなどは高さに対する割合。株は等倍で大きさを変える
  rotala: { rotala: true, uniform: true, height: [2.8, 6.2], flex: [0.05, 0.12], arch: [-0.05, 0.12], twist: [-0.2, 0.2],
            nodes: 26, branches: 3, leaf: 0.064, leafW: 0.0115, stemW: 0.0045, mound: 0.25 },
  carpet: { width: 0.06, segs: 2, outline: (t) => 1 - t * 0.85, cup: 0.0, height: [0.16, 0.36], flex: [0.08, 0.16], arch: [0.02, 0.08], twist: [-0.6, 0.6], tuft: 7 },
};

function stemGeometry(b, baseColor, tipColor) {
  const positions = [], colors = [], indices = [];
  const c = new THREE.Color();
  const quad = (pts, col) => {
    const i0 = positions.length / 3;
    for (const p of pts) { positions.push(...p); colors.push(col.r, col.g, col.b); }
    indices.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  };
  // 茎(十字に組んだ細い板)
  for (const [ax, az] of [[1, 0], [0, 1]]) {
    for (let i = 0; i < b.segs; i++) {
      const t0 = i / b.segs, t1 = (i + 1) / b.segs, w = b.width / 2;
      c.lerpColors(baseColor, tipColor, Math.pow(t0, 1.6)).multiplyScalar(0.8);
      quad([[-w * ax, t0, -w * az], [w * ax, t0, w * az], [w * ax, t1, w * az], [-w * ax, t1, -w * az]], c);
    }
  }
  // 葉: 節ごとに4枚、少しずつ向きを回す
  const nodes = 22;
  for (let n = 1; n < nodes; n++) {
    const t = n / nodes;
    c.lerpColors(baseColor, tipColor, Math.pow(t, 1.3));
    const len = 0.13 * (1 - t * 0.45), w = 0.028;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + n * 0.7;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const up = 0.035 + t * 0.02;
      quad([
        [px * w * 0.3, t, pz * w * 0.3],
        [dx * len * 0.5 + px * w, t + up * 0.5, dz * len * 0.5 + pz * w],
        [dx * len, t + up, dz * len],
        [dx * len * 0.5 - px * w, t + up * 0.5, dz * len * 0.5 - pz * w],
      ], c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 緑の有茎草(ロタラ類): 少し曲がった茎に、節ごとに向かい合う2枚の葉を90°ずつ回して付ける。
// 中ほどから脇芽が数本伸び、茂みが詰まって見える。茎と脇芽の先は短い葉の房で丸く終わる。
// 葉は2三角形のひし形を、中心線で少し折る。根元ほど暗く(茂みの中の影)、上ほど明るい。
function rotalaGeometry(b, baseColor, tipColor) {
  const positions = [], colors = [], indices = [];
  const c = new THREE.Color(), leafCol = new THREE.Color(), dark = new THREE.Color();
  const push = (p, col) => { positions.push(p[0], p[1], p[2]); colors.push(col.r, col.g, col.b); return positions.length / 3 - 1; };
  const rnd = makeRng(b.seed ?? 5);

  // 茎・脇芽の中心線(根元 p0、向き dir、長さ len、横へのうねり)
  function shoot(p0, dir, len, nodes, startT, wob) {
    const d = new THREE.Vector3(...dir).normalize();
    const side = new THREE.Vector3(-d.z, 0, d.x); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
    const pt = (u) => {
      const w = Math.sin(u * Math.PI * 1.3 + wob) * len * 0.05 * u;
      return new THREE.Vector3(p0[0], p0[1], p0[2]).addScaledVector(d, u * len).addScaledVector(side, w)
        .add(new THREE.Vector3(0, u * u * len * 0.18 * (1 - Math.abs(d.y)), 0));   // 脇芽は上へ反る
    };
    // 茎(細い三角柱、4区切り)
    const R = 3, segs = 4, base = positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs, p = pt(u), h = startT + (1 - startT) * u * (len / 1);
      c.lerpColors(baseColor, tipColor, Math.min(1, p.y)).multiplyScalar(0.35 + 0.35 * Math.min(1, p.y));
      for (let k = 0; k < R; k++) { const a = (k / R) * Math.PI * 2; push([p.x + Math.cos(a) * b.stemW, p.y, p.z + Math.sin(a) * b.stemW], c); }
    }
    for (let i = 0; i < segs; i++) for (let k = 0; k < R; k++) {
      const a0 = base + i * R + k, d0 = base + i * R + (k + 1) % R;
      indices.push(a0, a0 + R, d0, d0, a0 + R, d0 + R);
    }
    // 葉
    for (let n = 0; n < nodes; n++) {
      const u = (n + 0.6) / nodes;
      const p = pt(u);
      const y = Math.min(1, p.y);
      const top = Math.max(0, (u - 0.8) / 0.2);
      const len2 = b.leaf * (0.85 + 0.25 * Math.sin(Math.PI * u)) * (1 - top * 0.45);
      const shade = 0.26 + 0.85 * Math.pow(y, 1.0);
      leafCol.lerpColors(baseColor, tipColor, Math.pow(y, 1.3)).multiplyScalar(shade);
      dark.copy(leafCol).multiplyScalar(0.6);
      for (let k = 0; k < 2; k++) {
        const a = k * Math.PI + n * (Math.PI / 2) + rnd() * 0.5;
        leaf(p, a, len2, b.leafW * (1 - top * 0.3), 0.08 + 0.8 * top + rnd() * 0.25, leafCol, dark);
      }
    }
    // 先の房
    const tip = pt(1);
    leafCol.copy(tipColor).multiplyScalar(0.7 + 0.45 * Math.min(1, tip.y)); dark.copy(leafCol).multiplyScalar(0.62);
    for (let k = 0; k < 4; k++) leaf(tip, (k / 4) * Math.PI * 2 + rnd(), b.leaf * 0.5, b.leafW * 0.8, 1.0 + rnd() * 0.3, leafCol, dark);
  }

  // 葉1枚: 付け根 p から、向き a(水平の角度)、仰角 el で伸びる。先へ行くほど上へ反る
  function leaf(p, a, len, w, el, col, dk) {
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const ce = Math.cos(el), se = Math.sin(el);
    const at = (u) => [p.x + dx * u * len * ce, p.y + u * len * se + u * u * len * 0.22, p.z + dz * u * len * ce];
    const m = at(0.45), t = at(1);
    const i0 = push([p.x, p.y, p.z], dk);
    const iL = push([m[0] + px * w, m[1] - w * 0.35, m[2] + pz * w], col);
    const iT = push(t, col);
    const iR = push([m[0] - px * w, m[1] - w * 0.35, m[2] - pz * w], col);
    indices.push(i0, iL, iT, i0, iT, iR);
  }

  shoot([0, 0, 0], [0, 1, 0], 1, b.nodes, 0, rnd() * 6);
  for (let s = 0; s < b.branches; s++) {
    const u = 0.32 + 0.45 * (s / Math.max(1, b.branches - 1)) + rnd() * 0.06;
    const a = s * 2.4 + rnd();
    const tilt = 0.75 + rnd() * 0.4;
    const len = (1 - u) * (0.75 + rnd() * 0.3);
    shoot([Math.sin(u * 4) * 0.02, u, 0], [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)],
      len, Math.max(4, Math.round(b.nodes * len * 0.9)), u, rnd() * 6);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function bladeGeometry(kind, baseColor, tipColor) {
  const b = BLADE[kind];
  if (b.rotala) return rotalaGeometry(b, baseColor, tipColor);
  if (b.stem) return stemGeometry(b, baseColor, tipColor);
  if (b.tube) return tuftOf(tubeGeometry(b, baseColor, tipColor), b);
  const positions = [], colors = [], uvs = [], indices = [];
  const c = new THREE.Color();
  // 平らな葉(cup が 0)は中央の列が要らないので、幅方向を2列にして三角形を半分にする
  const cols = b.cup ? [-1, 0, 1] : [-1, 1];
  const nc = cols.length;
  for (let i = 0; i <= b.segs; i++) {
    const t = i / b.segs;
    const w = b.width * Math.max(b.outline(t), 0.02) * 0.5;
    c.lerpColors(baseColor, tipColor, Math.pow(t, 0.8));
    for (const s of cols) {
      positions.push(s * w, t, Math.abs(s) * b.cup);
      colors.push(c.r * (s === 0 ? 0.92 : 1), c.g * (s === 0 ? 0.92 : 1), c.b * (s === 0 ? 0.92 : 1));
      uvs.push((s + 1) / 2, t);
    }
  }
  for (let i = 0; i < b.segs; i++) {
    for (let j = 0; j < nc - 1; j++) {
      const a = i * nc + j, d = a + nc;
      indices.push(a, a + 1, d, a + 1, d + 1, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return b.tuft ? tuftOf(geo, b) : geo;
}

/** 小さな草や触手は、数本を放射状に束ねて1株にする */
function tuftOf(geo, b) {
  if (!b.tuft) return geo;
  const parts = [];
  for (let k = 0; k < b.tuft; k++) {
    const g = geo.clone();
    const tilt = (0.25 + (k % 3) * 0.18) * (b.tilt ?? 1);
    g.rotateX(tilt);
    g.scale(1, 0.7 + ((k * 0.37) % 0.6), 1);
    g.rotateY((k / b.tuft) * Math.PI * 2 + k * 0.4);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

/** イソギンチャクの触手: 細い筒。先端はふくらんで丸く、色が淡く光る */
function tubeGeometry(b, baseColor, tipColor) {
  const radial = b.radial ?? 5;
  const positions = [], colors = [], uvs = [], indices = [];
  const c = new THREE.Color();
  const rings = b.segs + 2;
  for (let i = 0; i <= rings; i++) {
    const t = Math.min(1, i / b.segs);
    // 先端の玉: 最後の2輪で太らせてから閉じる
    let w = b.width * 0.5 * (1 - t * 0.25);
    if (i === b.segs) w *= 1.25;
    if (i === b.segs + 1) w *= 0.95;
    if (i === rings) w = 0.0001;
    const y = i <= b.segs ? t : 1 + (i - b.segs) * b.width * 0.35;
    c.lerpColors(baseColor, tipColor, Math.pow(t, 1.6));
    if (i >= b.segs) c.copy(tipColor).multiplyScalar(1.15);
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      positions.push(Math.cos(a) * w, y, Math.sin(a) * w);
      colors.push(c.r, c.g, c.b);
      uvs.push(k / radial, t);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * (radial + 1) + k, d = a + radial + 1;
      indices.push(a, d, a + 1, a + 1, d, d + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createPlants(scene3d, cfg, palettes, uniforms, shaders, sandHeight, obstacles) {
  const currentDir = new THREE.Vector2(...cfg.currentDir).normalize();
  const groupsByType = { ribbon: [], sword: [], stem: [], rotala: [], carpet: [], tentacle: [] };
  for (const g of cfg.plants) groupsByType[g.type]?.push(g);

  const meshes = [];
  let seed = 1;
  for (const [type, groups] of Object.entries(groupsByType)) {
    if (!groups.length) continue;
    const pal = palettes.plants[type];
    const geo = bladeGeometry(type, new THREE.Color(pal.base), new THREE.Color(pal.tip));
    const b = BLADE[type];

    // 配置を先に集める(岩の中には生やさない)
    const items = [];
    for (const g of groups) {
      const rng = makeRng(seed++ * 97);
      let tries = 0, placed = 0;
      while (placed < g.count && tries++ < g.count * 6) {
        let x, z, density = 1;
        if (g.area) {
          x = g.area[0] + rng() * (g.area[1] - g.area[0]);
          z = g.area[2] + rng() * (g.area[3] - g.area[2]);
          // ノイズで群落の濃淡を作る(均一な芝生にしない)
          density = fbm2(x * 0.18 + 5, z * 0.18, 3) * 0.5 + 0.5;
          if (rng() > Math.pow(density, 2.2) * 1.6) continue;
        } else {
          const a = rng() * Math.PI * 2;
          const r = Math.sqrt(rng()) * g.radius;
          x = g.center[0] + Math.cos(a) * r;
          z = g.center[1] + Math.sin(a) * r * 0.8;
          density = 1 - r / g.radius;
        }
        const blocked = obstacles.some((o) => {
          const dx = x - o.center.x, dz = z - o.center.z;
          return dx * dx + dz * dz < Math.pow(o.radius * 0.8, 2) && o.center.y < 3;
        });
        if (blocked) continue;
        items.push({ g, x, z, density });
        placed++;
      }
    }
    // 画質で本数を減らしたときにも偏らないよう並びを混ぜる
    const shuffle = makeRng(seed * 31);
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(shuffle() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0,
    });
    patchUnderwater(mat, {
      shared: uniforms, shaders, key: `plant-${type}`, worldFromVertex: false,
      uniforms: { uCurrentDir: { value: currentDir } },
      vertex: [
        { at: '#include <common>', code: shaders.plant_pars_vertex, mode: 'after' },
        { at: '#include <begin_vertex>', code: shaders.plant_vertex, mode: 'replace' },
        { at: '#include <project_vertex>', code: shaders.plant_project, mode: 'replace' },
      ],
      fragment: [
        { at: '#include <common>', code: 'varying float vPlantH;', mode: 'after' },
        { at: '#include <emissivemap_fragment>', code: shaders.plant_fragment, mode: 'after' },
        // 薄い葉は表裏どちらも上からの光を受けるよう、法線を上向きに寄せる
        { at: '#include <normal_fragment_begin>', code: 'normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.5));', mode: 'after' },
      ],
    });

    const count = items.length;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const attr = new Float32Array(count * 4);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const col = new THREE.Color();
    const tints = pal.tints.map((t) => new THREE.Color(t));
    const rng = makeRng(seed * 13);
    const lerp = (r, v) => r[0] + (r[1] - r[0]) * v;
    for (let i = 0; i < count; i++) {
      const it = items[i];
      const hScale = type === 'carpet' || type === 'tentacle' ? 0.75 + 0.25 * it.density
        : b.mound != null ? 1 - b.mound * (1 - it.density) ** 1.5 + (rng() - 0.5) * 0.2   // 茂みは丸い頂(中心と外の差を小さく)
        : 0.55 + 0.45 * it.density;
      const h = lerp(b.height, rng()) * hScale;
      let sc;
      if (b.uniform) {
        // 茂み: 株の中心から外へ傾ける(外側ほど大きく)。大きさは等倍
        const g = it.g, cx = g.center?.[0] ?? it.x, cz = g.center?.[1] ?? it.z;
        const ox = it.x - cx, oz = it.z - cz, r = Math.hypot(ox, oz) || 1e-3, k = 1 - it.density;
        const lean = (0.08 + k * 0.42) * (g.lean ?? 1);
        q.setFromAxisAngle(new THREE.Vector3(oz / r, 0, -ox / r), -lean);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2));
        const hh = h * (g.height ?? 1);
        sc = new THREE.Vector3(hh, hh, hh);
      } else {
        e.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
        q.setFromEuler(e);
        const ws = 0.8 + rng() * 0.5;
        sc = new THREE.Vector3(ws, h, ws);
      }
      m.compose(new THREE.Vector3(it.x, sandHeight(it.x, it.z) - 0.05, it.z), q, sc);
      mesh.setMatrixAt(i, m);
      col.copy(tints[Math.floor(rng() * tints.length)]).multiplyScalar(1.1 + (rng() - 0.5) * 0.3);
      mesh.setColorAt(i, col);
      attr[i * 4] = rng() * Math.PI * 2;
      attr[i * 4 + 1] = lerp(b.flex, rng()) * Math.min(h / 4, 1.6);
      attr[i * 4 + 2] = lerp(b.arch, rng());
      attr[i * 4 + 3] = lerp(b.twist, rng());
    }
    geo.setAttribute('aPlant', new THREE.InstancedBufferAttribute(attr, 4));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene3d.add(mesh);
    meshes.push({ mesh, max: count });
  }

  return {
    meshes,
    setDensity(f) {
      for (const p of meshes) p.mesh.count = Math.max(1, Math.round(p.max * f));
    },
  };
}
