// ミズクラゲ: Blender で作った形(assets/jelly.bin)を、論文の拍動の数値で動かす(設計書 3, 4)
import * as THREE from 'three';

const MAX = 16;

// 1回の拍動(位相 p: 0〜1)。縮む 0.2、戻る 0.3、止まって滑る 0.5(Gemmell ら 2013)
export function bodyC(p) {
  p -= Math.floor(p);
  if (p < 0.2) { const x = p / 0.2; return x * x * (3 - 2 * x); }
  if (p < 0.5) { const x = (p - 0.2) / 0.3; return (1 - x) * (1 - x); }   // 弾性で戻る: はじめ速く、あとゆっくり
  return 0;
}
// 速さの形(1周の積分が 1)。縮む後半に最大、滑る間にもう一度(距離の約4割)
const bump = (p, a, b) => (p < a || p > b ? 0 : Math.sin(Math.PI * (p - a) / (b - a)) ** 2 / ((b - a) / 2));
export const speedShape = (p) => 0.58 * bump(p, 0.04, 0.5) + 0.42 * bump(p, 0.5, 0.96);

const COMMON = /* glsl */`
uniform float uTime, uUV;
uniform vec3 uColA, uColB;
attribute vec4 aPos;    // 位置 (m), 傘の直径 D (m)
attribute vec4 aQuat;   // 向き(傘の軸 = ローカルの +y)
attribute vec4 aState;  // 拍動の位相, 色相のずれ, 種, 速さ(0〜1)
varying vec3 vA, vB; varying float vFade;
float bodyC(float p) {
  p = fract(p);
  if (p < 0.2) { float x = p / 0.2; return x * x * (3.0 - 2.0 * x); }
  if (p < 0.5) { float x = (p - 0.2) / 0.3; return (1.0 - x) * (1.0 - x); }
  return 0.0;
}
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 hue(vec3 c, float h) {
  mat3 toY = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
  mat3 toR = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
  vec3 y = toY * c; float cs = cos(h), sn = sin(h);
  return max(toR * vec3(y.x, y.y * cs - y.z * sn, y.y * sn + y.z * cs), 0.0);
}
vec3 toWorld(vec3 local) { return aPos.xyz + qrot(aQuat, local * aPos.w); }
void shared3(vec3 w) {
  vec3 a = hue(uColA, aState.y), b = hue(uColB, aState.y);
  float wh = 0.5 * (1.0 - uUV);   // 寒天は白く透ける(写真)。光の色は半分だけ乗せる
  vA = mix(a, vec3(dot(a, vec3(0.333))) * 1.15, wh); vB = mix(b, vec3(dot(b, vec3(0.333))) * 1.15, wh);
  vFade = exp(-max(length(w - cameraPosition) - 2.4, 0.0) * 0.35);
}
`;

// 傘・管・生殖腺・口・感覚器: ゆるんだ形 P と縮んだ形 Q の間。縁(中心から遠い所)ほど少し遅れる
const bodyVert = /* glsl */`${COMMON}
attribute vec3 aQ, aM;
attribute float s;
varying vec3 vN, vW; varying float vS, vC, vTh;
void main() {
  vTh = atan(position.z, position.x);
  float r = clamp(length(position.xz) * 2.0, 0.0, 1.0);
  float lagS = max(s > 1.0 ? 2.0 - s : s, r);
  float c = bodyC(aState.x - 0.035 * lagS);
  vec3 p = mix(position, aQ, c), n = normalize(mix(normal, aM, c) + 1e-5);
  vec3 w = toWorld(p);
  vN = qrot(aQuat, n); vW = w; vS = s; vC = c;
  shared3(w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const bellFrag = /* glsl */`
uniform float uUV;
varying vec3 vA, vB, vN, vW; varying float vFade, vS, vC, vTh;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0), fres = pow(1.0 - ndv, 2.3);
  float outer = step(vS, 1.0), rim = smoothstep(0.86, 1.0, vS) * smoothstep(1.14, 1.0, vS);   // 縁(厚い寒天の帯)
  vec3 light = vA * (0.45 + 0.55 * max(N.y, 0.0)) + vB * 0.6;
  // 動画では傘全体が乳白にぼんやり光り、縁の側に細い放射状の筋(筋肉)が見える
  float stri = pow(0.5 + 0.5 * cos(vTh * 64.0), 6.0) * smoothstep(0.5, 0.95, vS) * smoothstep(1.3, 1.0, vS);
  vec3 col = light * (0.05 + fres * (0.32 + 0.15 * outer) + rim * 0.13 + stri * 0.08);
  col += rim * uUV * vec3(0.5, 0.35, 1.0) * 0.25;
  gl_FragColor = vec4(col * vFade * (1.0 + 0.15 * vC), 1.0);
}`;
const tissueFrag = (base, k, uvCol) => /* glsl */`
uniform float uUV;
varying vec3 vA, vB, vN, vW; varying float vFade;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  vec3 col = mix(vec3(${base}) * (vA + vB) * 0.6, vec3(${uvCol}), uUV) * ${k.toFixed(3)} * (0.45 + 0.8 * pow(1.0 - ndv, 1.5));
  gl_FragColor = vec4(col * vFade, 1.0);
}`;

// 口腕: 付け根は傘と一緒に動き、先ほど遅れて揺れる。速く進むと流れに沿って細まる
const armVert = /* glsl */`${COMMON}
attribute vec3 aQ, aM;
attribute float u, v, arm;
varying vec3 vN, vW; varying float vU, vV;
void main() {
  float c = bodyC(aState.x - 0.06 - 0.12 * u);
  vec3 p = mix(position, aQ, c);
  float k = pow(u, 1.4), sd = aState.z * 6.28 + arm * 1.7;
  p.xz *= 1.0 - 0.25 * aState.w * u;
  p += vec3(sin(uTime * 0.55 + u * 3.2 + sd), 0.0, cos(uTime * 0.47 + u * 2.7 + sd)) * 0.05 * k;
  vec3 w = toWorld(p);
  vN = qrot(aQuat, normalize(mix(normal, aM, c) + 1e-5)); vW = w; vU = u; vV = v;
  shared3(w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const armFrag = /* glsl */`
uniform float uUV;
varying vec3 vA, vB, vN, vW; varying float vFade, vU, vV;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float edge = smoothstep(0.75, 1.0, vV);   // 縮れた縁(刺胞が並ぶ)は明るい
  vec3 light = vA * 0.6 + vB * 0.5;
  vec3 col = light * (0.08 + pow(1.0 - ndv, 2.0) * 0.6 + edge * 0.5) + mix(vec3(0.75, 0.55, 0.85) * 0.03, vec3(0.6, 0.9, 1.0) * 0.12, uUV) * edge;
  gl_FragColor = vec4(col * vFade * (1.0 - 0.3 * vU), 1.0);
}`;

// 縁の触手: 付け根から垂れる線。縮むと内へ寄って流れ、止まって滑る間に外へ広がる
const tentVert = /* glsl */`${COMMON}
attribute vec3 aRootP, aRootQ, aOut;
attribute vec2 aLS;   // 長さ(D), 種
varying float vS;
void main() {
  float s = position.x;
  float cr = bodyC(aState.x - 0.035), cl = bodyC(aState.x - 0.05 - s * 0.12);
  vec3 root = mix(aRootP, aRootQ, cr);
  vec3 o = normalize(vec3(aOut.x, 0.0, aOut.z) + 1e-5);
  float L = aLS.x * (1.0 + 0.2 * (1.0 - aState.w));
  float flare = (0.12 + 0.32 * (1.0 - cl)) * (1.0 - 0.6 * aState.w) - 0.12 * cl;
  vec3 p = root + o * flare * L * sin(s * 1.4) + vec3(0.0, -L * s, 0.0);
  float sd = aLS.y * 40.0;
  p += vec3(sin(uTime * 0.7 + sd + s * 4.0), 0.0, cos(uTime * 0.6 + sd * 1.3 + s * 3.5)) * 0.06 * L * s * s;
  vec3 w = toWorld(p); vS = s; shared3(w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const tentFrag = /* glsl */`
uniform float uUV;
varying vec3 vA, vB; varying float vFade, vS;
void main() {
  vec3 c = (vA * 0.35 + vB * 0.4 + uUV * vec3(0.5, 0.4, 1.0) * 0.3) * pow(clamp(1.0 - vS, 0.0, 1.0), 1.2) * 0.32;
  gl_FragColor = vec4(c * vFade, 1.0);
}`;

const TYPES = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, f16: Uint16Array };

export async function createJellies(cfg) {
  const [man, bin] = await Promise.all([fetch('./assets/jelly.json').then((r) => r.json()), fetch('./assets/jelly.bin').then((r) => r.arrayBuffer())]);
  const arr = (d) => new TYPES[d.t](bin, d.o, d.n);
  const J = cfg.jelly, K = cfg.kinematics, Tk = cfg.tank;
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aQuat = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aState = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const U = { uTime: { value: 0 }, uUV: { value: 0 }, uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() } };
  const group = new THREE.Group(), geos = [];
  const add = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide };
  function inst(g) { g.setAttribute('aPos', aPos); g.setAttribute('aQuat', aQuat); g.setAttribute('aState', aState); g.instanceCount = MAX; geos.push(g); return g; }
  function part(name, vert, frag) {
    const d = man.parts[name], g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr(d.P), 3)); g.setAttribute('aQ', new THREE.BufferAttribute(arr(d.Q), 3));
    g.setAttribute('normal', new THREE.Float16BufferAttribute(arr(d.N), 3)); g.setAttribute('aM', new THREE.Float16BufferAttribute(arr(d.M), 3));
    for (const [k, a] of Object.entries(d.attr)) g.setAttribute(k, new THREE.BufferAttribute(arr(a), 1));
    if (!d.attr.s) g.setAttribute('s', new THREE.BufferAttribute(new Float32Array(d.v), 1));
    g.setIndex(new THREE.BufferAttribute(arr(d.i), 1));
    const o = new THREE.Mesh(inst(g), new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: U, ...add }));
    o.frustumCulled = false; group.add(o); return o;
  }
  part('bell', bodyVert, bellFrag);
  part('canals', bodyVert, tissueFrag('0.85, 0.6, 0.95', 0.16, '0.5, 0.4, 1.0'));
  part('gonads', bodyVert, tissueFrag('1.0, 0.6, 0.85', 0.85, '0.35, 1.0, 0.5'));
  part('manubrium', bodyVert, tissueFrag('0.8, 0.7, 0.95', 0.1, '0.4, 0.5, 1.0'));
  part('rhopalia', bodyVert, tissueFrag('1.0, 0.75, 0.35', 1.4, '1.0, 0.8, 0.3'));
  part('arms', armVert, armFrag);

  // 触手
  const T = man.tentacles, SEG = 10, n = T.n, pos = [], rp = [], rq = [], ro = [], ls = [];
  const P = arr(T.P), Q = arr(T.Q), Nn = arr(T.N), Ln = arr(T.length), Sd = arr(T.seed);
  for (let i = 0; i < n; i++) for (let k = 0; k < SEG; k++) for (const s of [k / SEG, (k + 1) / SEG]) {
    pos.push(s, 0, 0); rp.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); rq.push(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]); ro.push(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]); ls.push(Ln[i], Sd[i]);
  }
  const tg = new THREE.InstancedBufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('aRootP', new THREE.Float32BufferAttribute(rp, 3));
  tg.setAttribute('aRootQ', new THREE.Float32BufferAttribute(rq, 3)); tg.setAttribute('aOut', new THREE.Float32BufferAttribute(ro, 3)); tg.setAttribute('aLS', new THREE.Float32BufferAttribute(ls, 2));
  const tent = new THREE.LineSegments(inst(tg), new THREE.ShaderMaterial({ vertexShader: tentVert, fragmentShader: tentFrag, uniforms: U, ...add }));
  tent.frustumCulled = false; group.add(tent);

  // ---- 泳ぎ(設計書 4): 1回で stride × D 進む。曲がるのは縮む間だけ。水はゆっくり回る ----
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const R = Tk.radius, yTop = Tk.height / 2 - 0.12, yBot = -Tk.height / 2 + 0.15, list = [];
  const UP = new THREE.Vector3(0, 1, 0), ID = new THREE.Quaternion();
  for (let i = 0; i < MAX; i++) {
    const D = J.size[0] + (J.size[1] - J.size[0]) * rnd() ** 1.2;
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (R - 0.2);
    const axis = new THREE.Vector3(rnd() - 0.5, 1.2, rnd() - 0.5).normalize();
    list.push({ D, T: (K.period[0] + (K.period[1] - K.period[0]) * (D - J.size[0]) / (J.size[1] - J.size[0])) * (0.88 + 0.24 * rnd()),
      p: rnd(), pos: new THREE.Vector3(Math.cos(a) * r, yBot + ((i * 0.618034 + 0.31) % 1) * (yTop - yBot), Math.sin(a) * r), axis, q: new THREE.Quaternion().setFromUnitVectors(UP, axis),
      hue: (rnd() - 0.5) * 0.35, seed: rnd(), wander: rnd() * 100, speed: 0 });
  }
  function pickGoal(j, t) {   // 円柱の中で体積が一様になるように選ぶ
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (R - 0.25);
    // 移動中は中ほどを通る時間が長いので、目標の高さは上下の端に寄せる(全体で高さが一様になる)
    j.goal.set(Math.cos(a) * r, yBot + (0.5 - 0.5 * Math.cos(Math.PI * rnd())) * (yTop - yBot), Math.sin(a) * r);
    j.until = t + 10 + 2 * j.pos.distanceTo(j.goal) / (K.stride * j.D / j.T);   // 着くまでの時間の2倍で諦める
  }
  list.forEach((j, i) => { j.goal = new THREE.Vector3(); pickGoal(j, 0); j.goal.y = yBot + ((i * 0.618034 + 0.81) % 1) * (yTop - yBot); });   // 最初の高さは黄金比で散らす(何匹でも上下に広がる)
  let count = MAX;
  const want = new THREE.Vector3(), tmp = new THREE.Vector3(), cur = new THREE.Vector3(), qd = new THREE.Quaternion();
  function update(t, dt) {
    U.uTime.value = t;
    for (let i = 0; i < count; i++) {
      const j = list[i]; j.p += dt / j.T;
      const ph = j.p - Math.floor(j.p);
      // 行きたい向き: ゆるいノイズ + 壁・天井・底をよける
      // 水槽の中に一様に選んだ目標点へ向かう(上下に偏らない)。着いたか時間が来たら選び直す
      if (j.pos.distanceTo(j.goal) < j.D * 0.7 || t > j.until) pickGoal(j, t);
      want.subVectors(j.goal, j.pos).normalize();
      want.x += Math.sin(t * 0.05 + j.wander) * 0.35; want.z += Math.cos(t * 0.043 + j.wander * 1.3) * 0.35;
      // 逆さまにはならない(動画では横向きまで)。下へは斜めに泳ぎ、拍動をゆるめて沈む
      const down = want.y < -0.25;
      const rr = Math.hypot(j.pos.x, j.pos.z), lim = R - 0.08 - j.D * 0.6;
      if (rr > lim - 0.12) want.addScaledVector(tmp.set(-j.pos.x, 0, -j.pos.z).normalize(), (rr - lim + 0.12) * 12);
      if (j.pos.y > yTop - 0.05) want.y -= (j.pos.y - yTop + 0.05) * 30;
      if (j.pos.y < yBot + 0.05) want.y += (yBot + 0.05 - j.pos.y) * 30;
      want.normalize();
      if (want.y < -0.3) {   // 傾きは最大でおよそ 107°(横向きより少し下まで)
        const hx = want.x || Math.sin(j.wander), hz = want.z || Math.cos(j.wander), hl = Math.hypot(hx, hz), k = Math.sqrt(1 - 0.09) / hl;
        want.set(hx * k, -0.3, hz * k);
      }
      // 縮む間だけ向きを変える(Costello ら)
      if (ph < 0.2) {
        const k = Math.min(Math.sin(Math.PI * ph / 0.2) * K.turn * dt / (0.2 * j.T), 1);
        qd.setFromUnitVectors(j.axis, want); qd.slerp(ID, 1 - k);
        j.q.premultiply(qd).normalize(); j.axis.copy(UP).applyQuaternion(j.q);
        if (j.axis.y < -0.3) {   // 大回りで真下を通らないように、傾きの上限へ最小の回転で戻す
          const hl = Math.hypot(j.axis.x, j.axis.z) || 1; tmp.set(j.axis.x / hl * 0.954, -0.3, j.axis.z / hl * 0.954);
          j.q.premultiply(qd.setFromUnitVectors(j.axis, tmp)).normalize(); j.axis.copy(UP).applyQuaternion(j.q);
        }
      }
      const vmean = K.stride * j.D / j.T, v = vmean * speedShape(ph);
      j.speed = Math.min(v / (vmean * 2.2), 1);
      cur.set(-j.pos.z, 0, j.pos.x).multiplyScalar(Tk.swirl / R);   // 水は円柱のまわりをゆっくり回る
      j.pos.addScaledVector(j.axis, v * dt).addScaledVector(cur, dt); j.pos.y -= (down ? K.sinkDown : K.sink) * dt;
      for (let k = 0; k < count; k++) {   // 互いに重ならない
        if (k === i) continue; const o = list[k]; tmp.subVectors(j.pos, o.pos); const d = tmp.length(), m = (j.D + o.D) * 0.75;
        if (d < m && d > 1e-5) j.pos.addScaledVector(tmp, (m - d) / d * 0.5 * Math.min(dt * 3, 1));
      }
      const r2 = Math.hypot(j.pos.x, j.pos.z); if (r2 > lim) { j.pos.x *= lim / r2; j.pos.z *= lim / r2; }
      j.pos.y = THREE.MathUtils.clamp(j.pos.y, yBot - 0.05, yTop + 0.05);
      aPos.setXYZW(i, j.pos.x, j.pos.y, j.pos.z, j.D); aQuat.setXYZW(i, j.q.x, j.q.y, j.q.z, j.q.w); aState.setXYZW(i, j.p, j.hue, j.seed, j.speed);
    }
    aPos.needsUpdate = aQuat.needsUpdate = aState.needsUpdate = true;
  }
  return {
    group, U, update, list,
    setCount(c) { count = Math.min(c, MAX); geos.forEach((g) => { g.instanceCount = count; }); },
    setStrands(c) { tg.setDrawRange(0, Math.min(c, n) * SEG * 2); },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); },
  };
}
