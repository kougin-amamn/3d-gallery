// コースの形: 鋼鉄のレール2本と背骨、枕木、木組みの支柱、ループの鋼鉄の脚、電飾、トンネル、駅、巻き上げのチェーン。
// 寸法・色はすべて data/coaster.json の build に置く。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

// 中心線に沿った管(横 offR・上 offN にずらす)。every 点ごとに輪を置く
function sweepTube(line, offR, offN, radius, radial, every, from = 0, to = line.L, closed = true) {
  const rings = [];
  const ringCount = Math.max(2, Math.round((to - from) / (line.step * every)));
  const f = {};
  for (let k = 0; k <= ringCount; k++) {
    if (closed && k === ringCount && to - from >= line.L - 1e-6) break;
    const s = from + (to - from) * (k / ringCount);
    line.frameAt(s, f);
    rings.push({ c: f.pos.clone().addScaledVector(f.rig, offR).addScaledVector(f.nor, offN), r: f.rig.clone(), n: f.nor.clone(), s });
  }
  const full = closed && to - from >= line.L - 1e-6;
  const R = rings.length, segs = full ? R : R - 1;
  const posA = new Float32Array(R * (radial + 1) * 3), norA = new Float32Array(R * (radial + 1) * 3), uvA = new Float32Array(R * (radial + 1) * 2);
  for (let i = 0; i < R; i++) {
    const g = rings[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2 + Math.PI / radial;
      const nx = Math.cos(a), ny = Math.sin(a);
      const o = (i * (radial + 1) + j);
      const dx = g.r.x * nx + g.n.x * ny, dy = g.r.y * nx + g.n.y * ny, dz = g.r.z * nx + g.n.z * ny;
      posA.set([g.c.x + dx * radius, g.c.y + dy * radius, g.c.z + dz * radius], o * 3);
      norA.set([dx, dy, dz], o * 3);
      uvA.set([g.s, j / radial], o * 2);
    }
  }
  const idx = [];
  for (let i = 0; i < segs; i++) {
    const i2 = (i + 1) % R;
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = i2 * (radial + 1) + j, c = i2 * (radial + 1) + j + 1, d = i * (radial + 1) + j + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(posA, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(norA, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvA, 2));
  g.setIndex(idx);
  return g;
}

// 木の板のテクスチャ(白っぽく塗った木。継ぎ目と色むら)
function woodTexture(B) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = B.woodColor; x.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,250,240' : '90,80,70'},${Math.random() * 0.08})`;
    x.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 3, 8 + Math.random() * 40);
  }
  x.fillStyle = 'rgba(40,35,30,0.35)';
  for (const y of [0, 128]) x.fillRect(0, y, 64, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// 電飾の色: 区間の名前ごと(なければ既定)
function bulbColor(B, tag) { return new THREE.Color(B.bulbs.colors[tag] ?? B.bulbs.colors.default); }

export function buildTrack(line, cfg, groundAt) {
  const B = cfg.build;
  const group = new THREE.Group(); group.name = 'track';
  const steel = new THREE.MeshStandardMaterial({ color: B.railColor, metalness: 0.75, roughness: 0.38 });
  const spineMat = new THREE.MeshStandardMaterial({ color: B.spineColor, metalness: 0.6, roughness: 0.5 });
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture(B), roughness: 0.85, metalness: 0 });
  const legMat = new THREE.MeshStandardMaterial({ color: B.loopLegColor, metalness: 0.6, roughness: 0.45 });
  const mats = { steel, spineMat, wood, legMat };

  // ---- レールと背骨 ----
  const every = B.ringEvery;
  const rails = mergeGeometries([
    sweepTube(line, -B.gauge / 2, B.railHeight, B.railRadius, 6, every),
    sweepTube(line, B.gauge / 2, B.railHeight, B.railRadius, 6, every),
  ]);
  const railMesh = new THREE.Mesh(rails, steel); railMesh.name = 'rails';
  const spine = new THREE.Mesh(sweepTube(line, 0, B.spineDrop, B.spineRadius, 6, every), spineMat); spine.name = 'spine';
  group.add(railMesh, spine);

  // ---- 枕木(レールと背骨をつなぐ三角の骨組みを、平たい箱2本で表す) ----
  const tieGeo = new THREE.BoxGeometry(B.gauge + 0.16, 0.08, 0.14);
  const strutGeo = new THREE.BoxGeometry(0.06, 1, 0.06); strutGeo.translate(0, 0.5, 0);
  const nTies = Math.floor(line.L / B.tieSpacing);
  const ties = new THREE.InstancedMesh(tieGeo, steel, nTies);
  const struts = new THREE.InstancedMesh(strutGeo, spineMat, nTies * 2);
  const f = {};
  const strutLen = Math.hypot(B.gauge / 2, B.railHeight - B.spineDrop);
  const strutAng = Math.atan2(B.gauge / 2, B.railHeight - B.spineDrop);
  for (let i = 0; i < nTies; i++) {
    line.frameAt(i * B.tieSpacing, f);
    _p.copy(f.pos).addScaledVector(f.nor, B.railHeight - 0.05);
    ties.setMatrixAt(i, _m.compose(_p, f.quat, _s.set(1, 1, 1)));
    for (const side of [-1, 1]) {
      const local = new THREE.Matrix4().makeRotationZ(-side * strutAng);
      local.setPosition(0, B.spineDrop, 0);
      const base = new THREE.Matrix4().compose(f.pos, f.quat, _s.set(1, 1, 1));
      const sc = new THREE.Matrix4().makeScale(1, strutLen, 1);
      struts.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), base.multiply(local).multiply(sc));
    }
  }
  ties.name = 'ties'; struts.name = 'struts';
  group.add(ties, struts);

  // ---- 木組みの支柱(一定の間隔で、左右の柱・横木・筋かい) ----
  const box = new THREE.BoxGeometry(1, 1, 1);
  const parts = [];   // [x,y,z, sx,sy,sz, rotY, rotZ]
  const loopR = line.ranges.loop ?? [];
  const inLoop = (s) => loopR.some(([a, b]) => s > a - 4 && s < b + 4);
  const tunnelR = line.ranges.tunnel ?? [];
  const inTunnel = (s) => tunnelR.some(([a, b]) => s > a - 6 && s < b + 6);
  const st = line.ranges.station?.[0] ?? [0, 0];
  const inStation = (s) => s > st[0] - 2 && s < st[1] + 2;
  const legs = [];
  for (let s = 0; s < line.L; s += B.bentSpacing) {
    line.frameAt(s, f);
    if (inLoop(s) || inTunnel(s) || inStation(s)) continue;
    if (f.nor.y < 0.55) continue;
    const top = f.pos.y + B.spineDrop * f.nor.y - 0.15;
    if (top < B.minBent) continue;
    const side = new THREE.Vector3(f.rig.x, 0, f.rig.z).normalize();
    const yaw = Math.atan2(-side.z, side.x);   // 箱の X(幅)を横向きにする Y 回転
    const half = B.bentHalfWidth + top * B.bentSpread;   // 下ほど広がる
    const posts = [-1, 1].map((k) => {
      const tx = f.pos.x + side.x * B.bentHalfWidth * k, tz = f.pos.z + side.z * B.bentHalfWidth * k;
      const bx = f.pos.x + side.x * half * k, bz = f.pos.z + side.z * half * k;
      return { tx, tz, bx, bz, by: groundAt(bx, bz) };
    });
    for (const p of posts) {
      const h = top - p.by;
      const lean = Math.atan2(Math.hypot(p.bx - p.tx, p.bz - p.tz), h) * Math.sign((p.bx - f.pos.x) * side.x + (p.bz - f.pos.z) * side.z);
      parts.push([(p.tx + p.bx) / 2, (top + p.by) / 2, (p.tz + p.bz) / 2, B.postSize, Math.hypot(h, p.bx - p.tx, p.bz - p.tz), B.postSize, yaw, lean]);
    }
    // 横木と筋かい(高さ bentLevel ごと)
    const levels = Math.max(1, Math.round((top - posts[0].by) / B.bentLevel));
    for (let l = 1; l <= levels; l++) {
      const y = top - (top - posts[0].by) * (l / levels);
      const w = 2 * (B.bentHalfWidth + (top - y) * B.bentSpread);
      parts.push([f.pos.x, y + 0.05, f.pos.z, w, B.beamSize, B.beamSize, yaw, 0]);
      const y0 = top - (top - posts[0].by) * ((l - 1) / levels);
      const dh = y0 - y, dw = (w + 2 * (B.bentHalfWidth + (top - y0) * B.bentSpread)) / 2;
      const len = Math.hypot(dh, dw), ang = Math.atan2(dh, dw);
      if (l % 2) parts.push([f.pos.x, (y + y0) / 2, f.pos.z, len, B.beamSize * 0.8, B.beamSize * 0.8, yaw, ang]);
      else parts.push([f.pos.x, (y + y0) / 2, f.pos.z, len, B.beamSize * 0.8, B.beamSize * 0.8, yaw, -ang]);
    }
    // 背骨の下の受け
    parts.push([f.pos.x, top + 0.04, f.pos.z, 2 * B.bentHalfWidth + 0.3, 0.16, 0.22, yaw, 0]);
  }
  // 箱の向き: Y軸まわりに yaw(横木の長さ方向 = 横向き)、その面内で Z 回転
  const bents = new THREE.InstancedMesh(box, wood, parts.length);
  const e = new THREE.Euler();
  parts.forEach((q, i) => {
    e.set(0, q[6], q[7], 'YXZ');
    bents.setMatrixAt(i, _m.compose(_p.set(q[0], q[1], q[2]), _q.setFromEuler(e), _s.set(q[3], q[4], q[5])));
  });
  bents.name = 'bents';
  group.add(bents);

  // ---- ループの鋼鉄の脚(ループの両側、レールが真上を向く所から地面へ) ----
  for (const [a, b] of loopR) {
    const picks = [];
    for (let s = a; s < b; s += line.step) { line.frameAt(s, f); if (Math.abs(f.tan.y) > 0.97) picks.push(f.pos.clone().addScaledVector(f.nor, B.spineDrop)); }
    const groups = [];
    for (const p of picks) { const g = groups.find((q) => q[0].distanceTo(p) < 4); g ? g.push(p) : groups.push([p]); }
    for (const g of groups) {
      const p = g[Math.floor(g.length / 2)];
      const h = p.y - groundAt(p.x, p.z);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(B.loopLegRadius, B.loopLegRadius * 1.3, h, 10), legMat);
      leg.position.set(p.x, p.y - h / 2, p.z);
      legs.push(leg); group.add(leg);
    }
  }

  // ---- 電飾(レールの両脇。区間ごとの色。光が流れる) ----
  const nB = Math.floor(line.L / B.bulbs.spacing);
  const bulbGeo = new THREE.IcosahedronGeometry(B.bulbs.radius, 0);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, nB * 2);
  const sAttr = new Float32Array(nB * 2);
  // 偶数番を先に、奇数番を後に並べる(画質「低」では前半だけ描いて数を半分にする)
  let o = 0;
  for (const parity of [0, 1]) {
    for (let i = parity; i < nB; i += 2) {
      const s = i * B.bulbs.spacing;
      line.frameAt(s, f);
      const col = bulbColor(B, f.tag).multiplyScalar(B.bulbs.intensity);
      for (const side of [-1, 1]) {
        _p.copy(f.pos).addScaledVector(f.rig, side * B.bulbs.offset).addScaledVector(f.nor, B.bulbs.lift);
        bulbs.setMatrixAt(o, _m.compose(_p, f.quat, _s.set(1, 1, 1)));
        bulbs.setColorAt(o, col);
        sAttr[o] = s; o++;
      }
    }
  }
  bulbGeo.setAttribute('aS', new THREE.InstancedBufferAttribute(sAttr, 1));
  const uTime = { value: 0 };
  bulbMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uChase = { value: new THREE.Vector3(B.bulbs.chaseWave, B.bulbs.chaseSpeed, B.bulbs.chaseDepth) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS;\nuniform float uTime;\nuniform vec3 uChase;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = 1.0 - uChase.z * (0.5 + 0.5 * sin(aS * uChase.x - uTime * uChase.y));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * vGlow, opacity );');
  };
  bulbs.name = 'bulbs'; bulbs.frustumCulled = false;
  group.add(bulbs);

  // ---- トンネル(半円の覆い、中に細い灯り) ----
  const tunnelMat = new THREE.MeshStandardMaterial({ color: B.tunnel.color, roughness: 0.95, side: THREE.DoubleSide });
  for (const [a, b] of tunnelR) {
    const from = a - B.tunnel.extend, to = b + B.tunnel.extend;
    const shellGeos = [];
    const n = Math.round((to - from) / 1.5);
    // 軸をZ(進む向き)に寝かせた円筒の、上半分だけ
    const half = new THREE.CylinderGeometry(B.tunnel.radius, B.tunnel.radius, 1.55, 18, 1, true, Math.PI / 2, Math.PI);
    half.rotateX(Math.PI / 2);
    for (let k = 0; k < n; k++) {
      line.frameAt(from + (k + 0.5) * (to - from) / n, f);
      const yaw = Math.atan2(-f.tan.x, -f.tan.z);
      const g = half.clone();
      g.applyMatrix4(_m.compose(_p.set(f.pos.x, f.pos.y - 0.6, f.pos.z), _q.setFromEuler(new THREE.Euler(0, yaw, 0)), _s.set(1, 1, 1)));
      shellGeos.push(g);
    }
    const shell = new THREE.Mesh(mergeGeometries(shellGeos), tunnelMat); shell.name = 'tunnel';
    group.add(shell);
    // 入口の枠(明るい縁取り)
    for (const s of [from, to]) {
      line.frameAt(s, f);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(B.tunnel.radius, 0.12, 6, 24, Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(B.tunnel.rimColor).multiplyScalar(B.tunnel.rimIntensity), toneMapped: false }));
      ring.position.set(f.pos.x, f.pos.y - 0.6, f.pos.z);
      ring.lookAt(_p.set(f.pos.x + f.tan.x, f.pos.y - 0.6, f.pos.z + f.tan.z));   // 輪の面をレールに垂直に
      group.add(ring);
    }
  }

  // ---- 巻き上げのチェーン(レールの間の細い帯。模様を流す) ----
  const chainTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 8;
    const x = c.getContext('2d'); x.fillStyle = '#1a1a1c'; x.fillRect(0, 0, 64, 8);
    x.fillStyle = '#6d6d72'; for (let i = 0; i < 64; i += 8) x.fillRect(i, 1, 5, 6);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const chainMat = new THREE.MeshStandardMaterial({ map: chainTex, metalness: 0.6, roughness: 0.5 });
  for (const [a, b] of line.ranges.lift ?? []) {
    const g = sweepTube(line, 0, B.railHeight - 0.02, 0.05, 4, 1, a, b, false);
    chainTex.repeat.set(1 / B.chainPitch, 1);
    const ch = new THREE.Mesh(g, chainMat); ch.name = 'chain';
    group.add(ch);
  }

  // ---- 駅(ホーム・屋根・灯り・看板) ----
  const station = buildStation(line, B, f);
  group.add(station);

  return {
    group, mats, bulbs, uTime, chainTex, legs,
    setBulbFraction(k) { bulbs.count = Math.max(2, Math.round(nB * 2 * k)); },
    update(t, liftSpeed) { uTime.value = t; chainTex.offset.x = -((t * liftSpeed / B.chainPitch) % 1); },
  };
}

function buildStation(line, B, f) {
  const S = B.station;
  const g = new THREE.Group(); g.name = 'station';
  const [a, b] = line.ranges.station?.[0] ?? [0, 30];
  const mid = (a + b) / 2;
  line.frameAt(mid, f);
  const len = b - a + 6;
  const yaw = Math.atan2(-f.tan.x, -f.tan.z);
  g.position.copy(f.pos); g.rotation.y = yaw;
  const deck = new THREE.MeshStandardMaterial({ color: S.deckColor, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: S.roofColor, roughness: 0.6, metalness: 0.1 });
  const trim = new THREE.MeshStandardMaterial({ color: S.trimColor, roughness: 0.4, metalness: 0.6 });
  // ホーム(右側)と、反対側の通路
  for (const side of [1, -1]) {
    const w = side > 0 ? S.platformWidth : 1.2;
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, f.pos.y + 0.6, len), deck);
    p.position.set(side * (B.gauge / 2 + 0.9 + w / 2), -(f.pos.y + 0.6) / 2 + 0.6, 0);
    g.add(p);
  }
  // 屋根と柱
  const roofW = S.platformWidth + 6;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.35, len + 2), roofMat);
  roof.position.set(S.platformWidth / 2 - 0.5, S.roofHeight, 0);
  g.add(roof);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(roofW + 0.2, 0.18, len + 2.2), trim);
  edge.position.set(roof.position.x, S.roofHeight - 0.2, 0);
  g.add(edge);
  for (let z = -len / 2 + 2; z <= len / 2 - 2; z += S.pillarSpacing) {
    for (const x of [-2.4, S.platformWidth + 2.2]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, S.roofHeight, 10), trim);
      c.position.set(x, S.roofHeight / 2 - 0.0, z); g.add(c);
    }
  }
  // 屋根の縁の電球(駅らしい金色)
  const nb = Math.floor((len + 2) / 0.8) * 2 + Math.floor(roofW / 0.8) * 2;
  const bm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(S.bulbColor).multiplyScalar(S.bulbIntensity), toneMapped: false }), nb);
  let k = 0;
  const y = S.roofHeight - 0.35;
  for (let z = -(len + 2) / 2; z < (len + 2) / 2 && k < nb; z += 0.8) for (const x of [roof.position.x - roofW / 2, roof.position.x + roofW / 2]) bm.setMatrixAt(k++, _m.makeTranslation(x, y, z));
  for (let x = roof.position.x - roofW / 2; x < roof.position.x + roofW / 2 && k < nb; x += 0.8) for (const z of [-(len + 2) / 2, (len + 2) / 2]) bm.setMatrixAt(k++, _m.makeTranslation(x, y, z));
  bm.count = k;
  g.add(bm);
  // 看板
  const c = document.createElement('canvas'); c.width = 1024; c.height = 192;
  const x = c.getContext('2d');
  x.fillStyle = '#14101e'; x.fillRect(0, 0, 1024, 192);
  x.strokeStyle = S.signColor; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 172);
  x.fillStyle = S.signColor; x.font = '700 104px "Arial Black", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(S.signText, 512, 100);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(S.signWidth, S.signWidth * 192 / 1024), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) }));
  sign.position.set(roof.position.x, S.roofHeight + 1.0, len / 2 + 1.12);
  const sign2 = sign.clone(); sign2.position.z = -len / 2 - 1.12; sign2.rotation.y = Math.PI;
  g.add(sign, sign2);
  // ホームの灯り(本物の光源は1つ)
  const lamp = new THREE.PointLight(S.lightColor, S.lightIntensity, 40, 1.6);
  lamp.position.set(2, S.roofHeight - 0.8, 0);
  g.add(lamp);
  return g;
}
