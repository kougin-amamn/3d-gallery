// 線路: レール・枕木・道床。枕木と道床の模様を走った距離だけ流す
import * as THREE from 'three';
import { bakeMerge } from './merge.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function speckleTexture(seed, base, spread, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(size, size); const r = rng(seed);
  const col = new THREE.Color(base).convertLinearToSRGB();   // キャンバスには sRGB の値で書く(線形のまま書くと暗く沈む)
  // 石の粒: 小さなセルごとに明るさを変える
  const cell = 6, n = Math.ceil(size / cell), lum = []; for (let i = 0; i < n * n; i++) lum.push(1 + (r() - 0.5) * spread);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = lum[Math.floor(y / cell) * n + Math.floor(x / cell)] * (0.92 + r() * 0.16);
    const i = (y * size + x) * 4;
    img.data[i] = clamp(col.r * 255 * k, 0, 255); img.data[i + 1] = clamp(col.g * 255 * k, 0, 255);
    img.data[i + 2] = clamp(col.b * 255 * k, 0, 255); img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 道床の台形(線路と同じ向きに長い帯)。模様の位置は実寸から決め、長い線路でも縞が出ないよう区切って並べる
function bedGeo(profile, x0, x1, step = 20) {
  const pos = [], uv = [], idx = [], n = Math.ceil((x1 - x0) / step), run = [0];
  for (let i = 1; i < profile.length; i++) run.push(run[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  for (let k = 0; k < n; k++) for (let i = 0; i < profile.length - 1; i++) {
    const b = pos.length / 3, xa = x0 + k * step, xb = xa + step;
    for (const [x, q, v] of [[xa, i, 0], [xb, i, step], [xa, i + 1, 0], [xb, i + 1, step]]) { pos.push(x, profile[q][1], profile[q][0]); uv.push(run[q], v); }
    idx.push(b, b + 2, b + 1, b + 2, b + 3, b + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function makeMaterials(cfg) {
  return Object.fromEntries(Object.entries(cfg.materials).map(([k, v]) => [k, new THREE.MeshStandardMaterial({ ...v, name: k })]));
}

// ---------- 線路 ----------
export function buildTrack(cfg, M) {
  const t = cfg.track, g = new THREE.Group(); g.name = 'track';
  const len = t.from_x - t.to_x, cx = (t.from_x + t.to_x) / 2, rz = t.gauge / 2 + 0.0325;
  for (const s of [1, -1]) {
    for (const [h, w, y] of [[0.045, 0.065, -0.0225], [0.09, 0.018, -0.09], [0.02, 0.13, -0.145]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), M.rail); m.position.set(cx, y, s * rz); m.receiveShadow = true; g.add(m);
    }
  }
  // 枕木は見える範囲だけ(遠くは小さすぎて見えない)。レールと道床は山に入るまで続ける
  const [s0, s1] = t.sleeperRange, n = Math.ceil((s1 - s0) / t.sleeperStep) + 2;
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.16, 2.0), M.sleeper, n);
  const mtx = new THREE.Matrix4(); const r = rng(3); const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    mtx.makeTranslation(s1 - i * t.sleeperStep, -0.235, (r() - 0.5) * 0.03); sl.setMatrixAt(i, mtx);
    col.setScalar(0.9 + r() * 0.12); sl.setColorAt(i, col);
  }
  sl.receiveShadow = true; sl.castShadow = false;
  const sleepers = new THREE.Group(); sleepers.userData.dynamic = true; sleepers.add(sl); g.add(sleepers);
  const ballastTex = speckleTexture(11, cfg.materials.ballast.color, 0.55);
  M.ballast.map = ballastTex; M.ballast.color.set('#ffffff'); ballastTex.repeat.set(1.6, 1.6); ballastTex.anisotropy = 8;   // 浅い角度で縞が出ないように
  const ballast = new THREE.Mesh(bedGeo([[-2.2, -0.45], [-1.45, -0.16], [1.45, -0.16], [2.2, -0.45]], t.to_x, t.from_x), M.ballast); ballast.receiveShadow = true; g.add(ballast);
  // 地面は背景(terrain.js)が受け持つ
  bakeMerge(g, { castShadow: false });
  return {
    group: g,
    scroll(dist) { sleepers.position.x = -(dist % t.sleeperStep); ballastTex.offset.y = -dist * 1.6; },
  };
}
