// ミズクラゲ: 傘・縁の触手・口腕を、それぞれ1回のインスタンス描画で(設計書 2)
import * as THREE from 'three';

const MAX = 16, MAX_STRANDS = 128, SEGS = 12;

// 拍動: contract の割合ですばやく縮み、残りでゆっくり戻る(0〜1)。JS と GLSL で同じ式
export function pulse(t, k) { const p = t - Math.floor(t); return p < k ? Math.sin(p / k * Math.PI / 2) : (1 - (p - k) / (1 - k)) ** 2; }

const COMMON = /* glsl */`
uniform float uTime, uContract, uUV;
uniform vec3 uColA, uColB;
attribute vec4 aPos;   // x, y, z, 大きさ
attribute vec2 aTilt;  // x, z の傾き
attribute vec4 aPar;   // 位相, 拍動の速さ, 色相のずれ, 種
varying vec3 vA, vB; varying float vFade;
float pulseAt(float t) { float p = fract(t); return p < uContract ? sin(p / uContract * 1.5708) : pow(1.0 - (p - uContract) / (1.0 - uContract), 2.0); }
mat3 tiltM() {
  float cx = cos(aTilt.x), sx = sin(aTilt.x), cz = cos(aTilt.y), sz = sin(aTilt.y);
  return mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
}
vec3 hue(vec3 c, float h) {   // YIQ で色相を回す
  mat3 toY = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
  mat3 toR = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
  vec3 y = toY * c; float cs = cos(h), sn = sin(h);
  return max(toR * vec3(y.x, y.y * cs - y.z * sn, y.y * sn + y.z * cs), 0.0);
}
vec3 place(vec3 p) { return aPos.xyz + tiltM() * (p * aPos.w); }
void shared3(vec3 w) {
  vA = hue(uColA, aPar.z); vB = hue(uColB, aPar.z);
  vFade = exp(-max(length(w - cameraPosition) - 7.0, 0.0) * 0.07);
}
`;

const bellVert = /* glsl */`${COMMON}
varying vec3 vN, vW, vL; varying float vC;
void main() {
  float c = pulseAt(uTime * aPar.y + aPar.x);
  vec3 p = position; float r = length(p.xz);
  p.xz *= 1.0 - 0.2 * c * smoothstep(0.15, 1.0, r);
  p.y = p.y * (1.0 + 0.32 * c) - 0.06 * (1.0 - c) * smoothstep(0.8, 1.0, r);
  vec3 w = place(p);
  vN = tiltM() * normal; vW = w; vL = position; vC = c;
  shared3(w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const bellFrag = /* glsl */`
uniform float uUV;
varying vec3 vA, vB, vN, vW, vL; varying float vFade, vC;
void main() {
  vec3 N = normalize(vN + vec3(0.0, 1e-5, 0.0)), V = normalize(cameraPosition - vW);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0), fres = pow(1.0 - ndv, 2.4);
  vec2 q = vL.xz; float r = length(q);
  // 生殖腺: 4つの馬蹄形(外側が開いた輪)
  float g = 0.0;
  for (int k = 0; k < 4; k++) {
    float a = float(k) * 1.5708 + 0.785; vec2 cc = vec2(cos(a), sin(a)) * 0.34, d = q - cc;
    float ring = smoothstep(0.05, 0.012, abs(length(d) - 0.13));
    g += ring * (1.0 - smoothstep(0.35, 0.85, dot(normalize(d + 1e-4), normalize(cc))));
  }
  float canal = smoothstep(0.9, 1.0, cos(atan(q.y, q.x) * 16.0)) * smoothstep(0.25, 0.9, r);
  float rim = smoothstep(0.88, 1.0, r), core = 1.0 - smoothstep(0.0, 0.22, r);
  vec3 light = vA * (0.55 + 0.45 * max(N.y, 0.0)) + vB * pow(1.0 - ndv, 1.3);
  vec3 col = light * (0.03 + fres * 0.85 + canal * 0.12 + rim * 0.3 + core * 0.08);
  vec3 gon = mix(mix(vec3(1.0, 0.62, 0.92), vB, 0.35) * 0.5, vec3(0.3, 1.0, 0.35) * 2.2, uUV);   // ブラックライトでは蛍光の緑
  col += g * gon * (0.55 + 0.3 * vC) + rim * uUV * vec3(1.0, 0.55, 0.15) * 0.35;
  gl_FragColor = vec4(col * (1.0 + 0.2 * vC) * vFade, 1.0);
}`;

const tentVert = /* glsl */`${COMMON}
uniform float uLen;
attribute vec3 aStr;   // 角度, 長さ, 種
varying float vS;
void main() {
  float s = position.x, cl = pulseAt(uTime * aPar.y + aPar.x - s * 0.45);
  vec3 rad = vec3(cos(aStr.x), 0.0, sin(aStr.x));
  float L = uLen * (0.5 + 0.5 * aStr.y), flare = 0.1 + 0.4 * (1.0 - cl);
  vec3 p = rad * (1.0 - 0.2 * cl) * 0.98 + rad * flare * s * L * 0.55 + vec3(0.0, -s * L - 0.06 * (1.0 - cl), 0.0);
  p += vec3(sin(uTime * 0.6 + aStr.z * 6.28 + s * 3.0), 0.0, cos(uTime * 0.5 + aStr.z * 5.0 + s * 2.6)) * 0.14 * s * s;
  vec3 w = place(p); vS = s; shared3(w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const tentFrag = /* glsl */`
uniform float uUV;
varying vec3 vA, vB; varying float vFade, vS;
void main() {
  vec3 c = (vB * 0.55 + vA * 0.3 + uUV * vec3(0.9, 0.45, 0.1) * 0.4) * pow(clamp(1.0 - vS, 0.0, 1.0), 1.4) * 0.5;
  gl_FragColor = vec4(c * vFade, 1.0);
}`;

const armVert = /* glsl */`${COMMON}
attribute vec2 aUV;   // 長さの位置, 幅の位置(-1〜1)
varying vec2 vUV;
void main() {
  float u = aUV.x, c = pulseAt(uTime * aPar.y + aPar.x - u * 0.3);
  vec3 p = position;
  p.x += sin(uTime * 0.8 + u * 4.0 + aPar.w * 6.0) * 0.06 * u;
  p.z += cos(uTime * 0.7 + u * 3.5 + aPar.w * 4.0) * 0.06 * u;
  p.y += 0.1 * c * u;
  vec3 w = place(p); vUV = aUV; shared3(w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const armFrag = /* glsl */`
uniform float uUV;
varying vec3 vA, vB; varying float vFade; varying vec2 vUV;
void main() {
  float edge = abs(vUV.y);
  vec3 c = (vA * 0.22 + vB * 0.18) * (0.06 + 0.35 * edge * edge) + mix(vec3(0.9, 0.5, 0.8), vec3(0.4, 1.0, 0.5), uUV) * 0.05;
  gl_FragColor = vec4(c * (1.0 - vUV.x * 0.6) * vFade, 1.0);
}`;

function bellGeometry() {
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24, th = t * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(Math.sin(th) * (1 + 0.04 * t ** 4), 1e-3), 0.42 * Math.cos(th) ** 0.9)); }
  return new THREE.LatheGeometry(pts, 64);
}
function tentGeometry(rnd) {
  const pos = [], str = [];
  for (let i = 0; i < MAX_STRANDS; i++) {
    const a = rnd() * Math.PI * 2, l = rnd(), sd = rnd();   // ばらばらの順なので、数を減らしても全周に散る
    for (let k = 0; k < SEGS; k++) for (const s of [k / SEGS, (k + 1) / SEGS]) { pos.push(s, 0, 0); str.push(a, l, sd); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aStr', new THREE.Float32BufferAttribute(str, 3));
  return g;
}
function armGeometry(len) {
  const pos = [], uv = [], idx = [], NU = 20, NV = 6;
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4, dir = new THREE.Vector2(Math.cos(a), Math.sin(a)), base = pos.length / 3;
    for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
      const u = i / NU, v = j / NV * 2 - 1, w = 0.13 * (1 - 0.5 * u), frill = Math.sin(u * 13 + k * 1.7 + v * 1.5) * 0.06 * Math.abs(v) * (0.3 + u);
      const out = 0.06 + 0.12 * u;   // 少し外へ開きながら垂れる
      pos.push(dir.x * out - dir.y * v * w + dir.x * frill, 0.03 - u * len, dir.y * out + dir.x * v * w + dir.y * frill); uv.push(u, v);
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const p = base + i * (NV + 1) + j; idx.push(p, p + NV + 1, p + 1, p + 1, p + NV + 1, p + NV + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

export function createJellies(cfg) {
  const J = cfg.jelly; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const aTilt = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const aPar = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  const U = { uTime: { value: 0 }, uContract: { value: J.contract }, uUV: { value: 0 }, uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() } };
  const group = new THREE.Group(), geos = [];
  function part(geo, vert, frag, extra, Kind) {
    const ig = new THREE.InstancedBufferGeometry().copy(geo); geo.dispose();
    ig.setAttribute('aPos', aPos); ig.setAttribute('aTilt', aTilt); ig.setAttribute('aPar', aPar); ig.instanceCount = MAX;
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...U, ...extra }, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const o = new Kind(ig, m); o.frustumCulled = false; group.add(o); geos.push(ig); return ig;
  }
  part(bellGeometry(), bellVert, bellFrag, {}, THREE.Mesh);
  const tent = part(tentGeometry(rnd), tentVert, tentFrag, { uLen: { value: J.tentLen } }, THREE.LineSegments);
  part(armGeometry(J.armLen), armVert, armFrag, {}, THREE.Mesh);

  const B = J.bounds, list = [];
  for (let i = 0; i < MAX; i++) {
    const period = J.period[0] + rnd() * (J.period[1] - J.period[0]);
    const j = { p: new THREE.Vector3((rnd() - 0.5) * B.r * 1.6, B.yMin + rnd() * (B.yMax - B.yMin), (rnd() - 0.5) * B.r * 1.6), v: new THREE.Vector3(), tx: 0, tz: 0, c: 0,
      size: J.size[0] + (J.size[1] - J.size[0]) * rnd() ** 1.3, freq: 1 / period, phase: rnd(), seed: rnd() * 100 };
    aPar.setXYZW(i, j.phase, j.freq, (rnd() - 0.5) * 0.5, rnd());
    list.push(j);
  }
  let count = MAX;
  const up = new THREE.Vector3();
  function update(t, dt) {
    U.uTime.value = t;
    for (let i = 0; i < count; i++) {
      const j = list[i], c = pulse(t * j.freq + j.phase, J.contract), dc = c - j.c; j.c = c;
      // 傾き: ゆるいノイズ + 壁や上下の端では内向きに
      const r = Math.hypot(j.p.x, j.p.z), wall = Math.max(0, r - B.r * 0.7) / (B.r * 0.3);
      let gx = Math.sin(t * 0.07 + j.seed) * 0.3, gz = Math.cos(t * 0.06 + j.seed * 1.7) * 0.3;
      if (r > 1e-3) { gz += (j.p.x / r) * wall * 0.9; gx -= (j.p.z / r) * wall * 0.9; }
      if (j.p.y > B.yMax) { gx += Math.sign(Math.sin(j.seed)) * 0.6; }
      j.tx += (gx - j.tx) * Math.min(dt * 0.4, 1); j.tz += (gz - j.tz) * Math.min(dt * 0.4, 1);
      up.set(-Math.sin(j.tz) * Math.cos(j.tx), Math.cos(j.tz) * Math.cos(j.tx), Math.sin(j.tx));
      // 漂いたい高さ(ゆっくり変わる)より下なら強く、上なら弱く押し出す
      const goal = B.yMin + 0.5 + (B.yMax - B.yMin - 2.2) * (0.5 + 0.5 * Math.sin(t * 0.045 + j.seed * 3.1));
      const gain = THREE.MathUtils.clamp(0.55 + (goal - j.p.y) * 0.5, 0.08, 1.6);
      if (dc > 0) j.v.addScaledVector(up, dc * J.thrust * gain * (0.6 + j.size * 0.5));
      j.v.multiplyScalar(Math.exp(-J.drag * dt)); j.v.y -= J.sink * dt;
      if (j.p.y > B.yMax) j.v.y -= (j.p.y - B.yMax) * 0.8 * dt;
      if (j.p.y < B.yMin) j.v.y += (B.yMin - j.p.y) * 0.8 * dt;
      if (r > B.r) { j.v.x -= j.p.x / r * (r - B.r) * 0.5 * dt; j.v.z -= j.p.z / r * (r - B.r) * 0.5 * dt; }
      for (let k = 0; k < count; k++) {   // 互いに少し離れる
        if (k === i) continue; const o = list[k], dx = j.p.x - o.p.x, dy = j.p.y - o.p.y, dz = j.p.z - o.p.z, d2 = dx * dx + dy * dy + dz * dz, rr = (j.size + o.size) * 1.4;
        if (d2 < rr * rr && d2 > 1e-6) { const f = (rr - Math.sqrt(d2)) * 0.6 * dt / Math.sqrt(d2); j.v.x += dx * f; j.v.y += dy * f; j.v.z += dz * f; }
      }
      j.p.addScaledVector(j.v, dt);
      aPos.setXYZW(i, j.p.x, j.p.y, j.p.z, j.size); aTilt.setXY(i, j.tx, j.tz);
    }
    aPos.needsUpdate = true; aTilt.needsUpdate = true;
  }
  return {
    group, U, update,
    setCount(n) { count = Math.min(n, MAX); geos.forEach((g) => { g.instanceCount = count; }); },
    setStrands(n) { tent.setDrawRange(0, Math.min(n, MAX_STRANDS) * SEGS * 2); },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); },
  };
}
