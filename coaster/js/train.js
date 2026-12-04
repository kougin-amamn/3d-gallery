// 車両: 3両編成、1両に2列。赤い車体に金の帯、黒い座席、金の安全バー。先頭は丸い鼻と前照灯。
// 車両の原点はコースの中心線(レールの中心)。正面は -Z、上は +Y。寸法は data/coaster.json の train。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 角の丸い箱(細かく割った箱の頂点を、内側の箱 + 法線 × 半径 に動かす)
function roundBox(w, h, d, r, seg = 3) {
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(THREE.MathUtils.clamp(v.x, -hx, hx), THREE.MathUtils.clamp(v.y, -hy, hy), THREE.MathUtils.clamp(v.z, -hz, hz));
    v.sub(c); if (v.lengthSq() > 0) v.normalize().multiplyScalar(r);
    p.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z);
  }
  g.computeVertexNormals();
  return g;
}
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };

export function buildTrain(cfg) {
  const C = cfg.train;
  const paint = new THREE.MeshPhysicalMaterial({ color: C.paint, roughness: 0.32, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const gold = new THREE.MeshStandardMaterial({ color: C.gold, roughness: 0.28, metalness: 1 });
  const seat = new THREE.MeshStandardMaterial({ color: C.seat, roughness: 0.65 });
  const dark = new THREE.MeshStandardMaterial({ color: C.chassis, roughness: 0.6, metalness: 0.5 });
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.headlight).multiplyScalar(4), toneMapped: false });

  const L = C.length, W = C.width, y0 = C.floor;
  function car(front) {
    const paintG = [], goldG = [], seatG = [], darkG = [];
    darkG.push(at(new THREE.BoxGeometry(W * 0.8, 0.22, L * 0.92), 0, y0 - 0.2, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {   // 車輪(レールの上)
      const wg = new THREE.CylinderGeometry(0.17, 0.17, 0.14, 14); wg.rotateZ(Math.PI / 2);
      darkG.push(at(wg, sx * cfg.build.gauge / 2, cfg.build.railHeight + 0.17, sz * L * 0.32));
    }
    paintG.push(at(roundBox(W, 0.46, L, 0.12), 0, y0 + 0.2, 0));
    for (const sx of [-1, 1]) {
      paintG.push(at(roundBox(0.14, 0.42, L - 0.1, 0.06), sx * (W / 2 - 0.07), y0 + 0.6, 0));   // 低い側壁
      goldG.push(at(new THREE.BoxGeometry(0.02, 0.06, L * 0.96), sx * (W / 2 + 0.005), y0 + 0.28, 0));   // 金の帯
    }
    paintG.push(at(roundBox(W, 0.5, 0.16, 0.06), 0, y0 + 0.62, -L / 2 + 0.08));
    for (const row of [0, 1]) {
      const z = -L / 2 + 0.55 + row * C.rowPitch;
      seatG.push(at(roundBox(W - 0.34, 0.14, 0.5, 0.05), 0, y0 + 0.5, z + 0.05));
      seatG.push(at(roundBox(W - 0.34, 0.66, 0.14, 0.06), 0, y0 + 0.82, z + 0.32));   // 背もたれ(高め)
      for (const sx of [-1, 1]) {   // 安全バー(U字)
        const bar = new THREE.TorusGeometry(0.2, 0.028, 6, 16, Math.PI);
        bar.rotateX(Math.PI / 2); bar.rotateY(Math.PI / 2);
        goldG.push(at(bar, sx * 0.3, y0 + 0.78, z - 0.12));
      }
    }
    if (front) {   // 丸い鼻と前照灯
      const nose = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      nose.rotateX(-Math.PI / 2); nose.scale(W / 2, 0.36, 0.75);
      paintG.push(at(nose, 0, y0 + 0.24, -L / 2));
      goldG.push(at(new THREE.TorusGeometry(0.15, 0.03, 6, 20), 0, y0 + 0.3, -L / 2 - 0.69));
    }
    const g = new THREE.Group();
    const add = (list, m) => { if (list.length) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = true; g.add(mesh); } };
    add(paintG, paint); add(goldG, gold); add(seatG, seat); add(darkG, dark);
    if (front) {
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), lamp);
      lens.position.set(0, y0 + 0.3, -L / 2 - 0.715); lens.rotation.y = Math.PI;   // 円は +Z 向きなので、正面(-Z)へ向ける
      g.add(lens);
    }
    return g;
  }

  const group = new THREE.Group(); group.name = 'train';
  const cars = [];
  for (let i = 0; i < C.cars; i++) { const c = car(i === 0); cars.push(c); group.add(c); }

  // 前照灯(本物の光源。画質「高」だけ)
  const head = new THREE.SpotLight(C.headlight, C.headlightIntensity, 70, 0.45, 0.6, 1.4);
  head.position.set(0, y0 + 0.3, -L / 2 - 0.8);
  head.target.position.set(0, y0 - 1.5, -30);
  cars[0].add(head, head.target);

  const f = {};
  return {
    group, cars, head,
    // s は先頭の位置。各両はその位置での向きを取る
    place(line, s) {
      for (let i = 0; i < cars.length; i++) {
        line.frameAt(s - C.frontGap - i * C.gap, f);
        cars[i].position.copy(f.pos); cars[i].quaternion.copy(f.quat);
      }
      cars[0].updateMatrixWorld();
    },
    seat: new THREE.Vector3(C.seat_[0], C.seat_[1], C.seat_[2]),   // 先頭の両の、目の位置(両の座標)
  };
}
