// 足回り: 転輪(片側5つ、2枚合わせ)・前の誘導輪・後ろの起動輪・履帯。
// 履帯は、車輪のまわりを囲む輪郭(凸包)に沿って板を並べ、走った距離だけ送る。左右は別々に動く(曲がるとき)。
// 座標は車体と同じ(前 +Z、左 +X、地面 y=0)。足回りは地面に付いたまま、車体だけが傾く。寸法は data/tank.json の running。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePaint } from './paint.js';

function wheelGeometry(r, w, holes) {
  // ゴムの輪 + くぼんだ円盤 + 中心のハブ。軸は X
  const parts = [];
  const tyre = new THREE.CylinderGeometry(r, r, w, 28, 1, false); tyre.rotateZ(Math.PI / 2); parts.push(['rubber', tyre]);
  const lathe = new THREE.LatheGeometry([new THREE.Vector2(0.001, w / 2 - 0.05), new THREE.Vector2(r * 0.35, w / 2 - 0.03), new THREE.Vector2(r * 0.8, w / 2 - 0.06), new THREE.Vector2(r * 0.86, w / 2 + 0.004)], 24);
  lathe.rotateZ(-Math.PI / 2);
  const back = lathe.clone(); back.rotateY(Math.PI);
  parts.push(['metal', lathe], ['metal', back]);
  for (let i = 0; i < holes; i++) {   // 円盤の穴(暗い丸)
    const a = (i / holes) * Math.PI * 2;
    for (const s of [1, -1]) {
      const h = new THREE.CircleGeometry(r * 0.13, 10); h.rotateY(s * Math.PI / 2);
      h.translate(s * (w / 2 - 0.035), Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
      parts.push(['hole', h]);
    }
  }
  const hub = new THREE.CylinderGeometry(r * 0.16, r * 0.16, w + 0.04, 10); hub.rotateZ(Math.PI / 2); parts.push(['metal', hub]);
  const by = (k) => { const l = parts.filter((p) => p[0] === k); return l.length ? mergeGeometries(l.map((p) => p[1].index ? p[1].toNonIndexed() : p[1])) : null; };
  return { rubber: by('rubber'), metal: by('metal'), hole: by('hole') };
}

function sprocketGeometry(r, w, teeth) {
  const s = new THREE.Shape();
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2, rr = i % 2 ? r : r * 0.86;
    i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const parts = [];
  for (const x of [-w / 2, w / 2 - 0.06]) {
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
    g.rotateY(Math.PI / 2); g.translate(x, 0, 0); parts.push(g);
  }
  const hub = new THREE.CylinderGeometry(r * 0.55, r * 0.55, w, 16); hub.rotateZ(Math.PI / 2); parts.push(hub.toNonIndexed());
  return mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g));
}

// 履帯の板1枚(正面が +Z = 進む向き、外側が -Y。並べるときに裏返す)。
// 鋼の板と2本のピンの筒、両端の大きな連結具、内側の誘導の突起。ゴムのパッドは別の形(色が違う)
function linkGeometry(L) {
  const p = [];
  const w = L.width, th = L.thick, pc = L.pitch;
  p.push(new THREE.BoxGeometry(w - 0.1, th * 0.6, pc * 0.78));                                                      // 板
  for (const z of [-pc * 0.32, pc * 0.32]) { const c = new THREE.CylinderGeometry(th * 0.42, th * 0.42, w - 0.12, 8); c.rotateZ(Math.PI / 2); p.push(c.translate(0, 0, z)); }   // ピンの筒
  for (const s of [1, -1]) {                                                                                          // 端の連結具(つなぎ目をまたぐ箱)
    p.push(new THREE.BoxGeometry(L.connW, L.connH, L.connL).translate(s * (w / 2 - L.connW / 2 + 0.02), 0, pc / 2));
    p.push(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).rotateZ(Math.PI / 2).translate(s * (w / 2 + 0.03), 0, pc / 2));   // ボルトの頭
  }
  for (const s of [1, -1]) p.push(new THREE.BoxGeometry(0.045, L.hornH, 0.07).translate(s * 0.065, -th * 0.3 - L.hornH / 2, 0));   // 誘導の突起(内側)
  return mergeGeometries(p.map((g) => g.index ? g.toNonIndexed() : g));
}
function padGeometry(L) {
  const p = [];
  for (const s of [1, -1]) p.push(new THREE.BoxGeometry((L.width - 0.16) / 2 - 0.02, 0.035, L.pitch * 0.62).translate(s * (L.width - 0.16) / 4, L.thick * 0.3 + 0.017, 0));
  return mergeGeometries(p.map((g) => g.toNonIndexed()));
}

// 2次元の凸包(z, y)
function hull2(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));   // 反時計回り(z右・y上): 下の走りは前へ、上の走りは後ろへ
}

export function buildRunning(cfg) {
  const R = cfg.running, P = cfg.paint;
  const group = new THREE.Group(); group.name = 'running';
  const rubber = new THREE.MeshStandardMaterial({ color: P.rubber, roughness: 0.92 });
  const metal = makePaint(P, { camo: false, color: P.green, roughness: 0.72, grime: 1.6 });
  const holeMat = new THREE.MeshBasicMaterial({ color: '#0d0e0c' });
  const steel = makePaint(P, { camo: false, color: P.trackSteel, roughness: 0.6, grime: 1.8, metal: 0.5 });

  // ---- 車輪(インスタンス): 転輪、誘導輪、起動輪 ----
  const wheels = [];   // { x, y, z, r, kind }
  for (const s of [1, -1]) {
    for (const z of R.roadZ) for (const dx of [-1, 1]) wheels.push({ x: s * (R.trackX + dx * R.pairGap / 2), y: R.roadR + R.link.thick, z, r: R.roadR, kind: 'road' });
    wheels.push({ x: s * R.trackX, y: R.idler[1], z: R.idler[0], r: R.idlerR, kind: 'idler' });
    wheels.push({ x: s * R.trackX, y: R.sprocket[1], z: R.sprocket[0], r: R.sprocketR, kind: 'sprocket' });
    for (const z of R.returnZ) wheels.push({ x: s * R.trackX, y: R.returnY, z, r: R.returnR, kind: 'return' });
  }
  const road = wheelGeometry(R.roadR, R.roadW, 6);
  const idl = wheelGeometry(R.idlerR, R.roadW * 2, 6);
  const spr = sprocketGeometry(R.sprocketR, R.roadW * 2 + 0.06, R.teeth);
  const ret = wheelGeometry(R.returnR, R.roadW, 0);
  const sets = {};
  const mk = (kind, geo, mat, name) => {
    const list = wheels.filter((w) => w.kind === kind);
    const m = new THREE.InstancedMesh(geo, mat, list.length); m.name = name; m.castShadow = true; m.receiveShadow = true;
    group.add(m); (sets[kind] ??= []).push({ mesh: m, list });
  };
  mk('road', road.rubber, rubber, 'road-rubber'); mk('road', road.metal, metal, 'road-disc'); mk('road', road.hole, holeMat, 'road-holes');
  mk('idler', idl.rubber, rubber, 'idler-rubber'); mk('idler', idl.metal, metal, 'idler-disc'); mk('idler', idl.hole, holeMat, 'idler-holes');
  mk('sprocket', spr, steel, 'sprocket');
  mk('return', ret.rubber, rubber, 'return-rubber'); mk('return', ret.metal, metal, 'return-disc');

  // ---- 履帯の輪郭(車輪を囲む凸包)を、一定の長さに区切る ----
  const t = R.link.thick / 2;
  const pts = [];
  const circ = (z, y, r) => { for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; pts.push([z + Math.cos(a) * (r + t), y + Math.sin(a) * (r + t)]); } };
  for (const z of R.roadZ) circ(z, R.roadR + R.link.thick, R.roadR);
  circ(R.idler[0], R.idler[1], R.idlerR);
  circ(R.sprocket[0], R.sprocket[1], R.sprocketR * 0.93);
  for (const z of R.returnZ) circ(z, R.returnY, R.returnR);
  const poly = hull2(pts);
  const cum = [0];
  for (let i = 1; i <= poly.length; i++) { const a = poly[i - 1], b = poly[i % poly.length]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const per = cum[poly.length];
  const nLinks = Math.round(per / R.link.pitch);
  const pitch = per / nLinks;
  const at = (s) => {
    s = ((s % per) + per) % per;
    let lo = 0, hi = poly.length;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const a = poly[lo], b = poly[(lo + 1) % poly.length], f = (s - cum[lo]) / (cum[lo + 1] - cum[lo]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[1] - a[1], b[0] - a[0])];
  };
  const links = new THREE.InstancedMesh(linkGeometry(R.link), steel, nLinks * 2);
  links.name = 'tracks'; links.castShadow = true; links.receiveShadow = true;
  const pads = new THREE.InstancedMesh(padGeometry(R.link), rubber, nLinks * 2);
  pads.name = 'track-pads'; pads.receiveShadow = true;
  group.add(links, pads);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const state = { off: [0, 0], rot: { road: [0, 0], idler: [0, 0], sprocket: [0, 0], return: [0, 0] } };

  function place() {
    // 車輪
    for (const kind of Object.keys(sets)) for (const { mesh, list } of sets[kind]) {
      list.forEach((w, i) => {
        const side = w.x > 0 ? 0 : 1;
        m4.compose(v.set(w.x, w.y, w.z), q.setFromEuler(e.set(state.rot[kind][side], 0, 0)), one);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    // 履帯の板: 輪郭に沿って並べ、外側(輪郭の外向き)を +Y にする
    for (let side = 0; side < 2; side++) {
      const x = side === 0 ? R.trackX : -R.trackX;
      for (let i = 0; i < nLinks; i++) {
        const [z, y, ang] = at(i * pitch + state.off[side]);
        // 輪郭の向き ang(z 方向から y 方向へ)。反時計回りなので外向きは進む向きを -90° 回した向き
        e.set(-ang, 0, 0);   // X 軸まわり: +Z を (cos, sin) の向きへ
        m4.compose(v.set(x, y, z), q.setFromEuler(e), one);
        // 板の +Y(外)が外向きになるよう、上下を合わせる
        m4.multiply(new THREE.Matrix4().makeRotationX(Math.PI));
        links.setMatrixAt(side * nLinks + i, m4);
        pads.setMatrixAt(side * nLinks + i, m4);
      }
    }
    links.instanceMatrix.needsUpdate = true; pads.instanceMatrix.needsUpdate = true;
  }
  place();

  return {
    group, nLinks, per,
    // 左右それぞれの進んだ距離(m)
    advance(dLeft, dRight) {
      const d = [dLeft, dRight];
      for (let s = 0; s < 2; s++) {
        state.off[s] -= d[s];   // 下の板は地面に止まる = 車体から見て後ろへ流れる
        for (const k of Object.keys(state.rot)) {
          const r = k === 'road' ? R.roadR : k === 'idler' ? R.idlerR : k === 'sprocket' ? R.sprocketR : R.returnR;
          state.rot[k][s] += d[s] / r;
        }
      }
      place();
    },
  };
}
