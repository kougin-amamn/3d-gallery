// 光の浅瀬: 共有の GLSL。設計は docs/design/shallows.md
// 波の関数(水面と光の網目で共有)、水中の光と水の色、各素材のシェーダー。

// ---- 波: 正弦波 12 本。波数は網目の1枚 L の整数倍(main.js で換算)なので、L ごとに継ぎ目なくつながる ----
export const WAVE = /* glsl */`
uniform vec4 uWaves[12];  // kx, kz, 高さ, 位相
uniform float uWaveT;     // 時刻 × 速さ
uniform float uWaveAmp;
void waveAt(vec2 p, out float h, out vec2 g) {
  h = 0.0; g = vec2(0.0);
  for (int i = 0; i < 12; i++) {
    vec4 w = uWaves[i];
    float k = length(w.xy);
    float ph = dot(w.xy, p) - sqrt(9.81 * k) * uWaveT + w.w;   // 深い水の分散関係
    float a = w.z * uWaveAmp;
    h += a * sin(ph);
    g += a * w.xy * cos(ph);
  }
}
`;

// ---- 水中の光と色(景色の素材すべてと後処理で共有) ----
export const UW = /* glsl */`
uniform vec3 uSunW;        // 水中で光の来る向き(屈折後、上向き)
uniform vec3 uSunCol;      // 水面のすぐ下での光の色 × 強さ
uniform vec3 uAmbTop, uAmbBot;
uniform vec3 uWaterUp, uWaterHor, uWaterDeep;
uniform vec3 uExt;         // 1m あたりの吸収(赤が先に消える)
uniform float uSurfY, uFloorY, uTileL, uCaustStr, uDisp, uCloudAmt, uTime, uGlow;
uniform sampler2D uCaust;

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
// 雲の影: 大きくゆっくり。網目の繰り返しも目立たなくする
float cloudAt(vec2 c) {
  vec2 q = c * 0.03 + vec2(uTime * 0.011, uTime * 0.004);
  float n = vnoise(q) * 0.62 + vnoise(q * 2.3 + 3.7) * 0.38;
  return 1.0 - uCloudAmt * smoothstep(0.48, 0.78, n);
}
// 点から太陽の向きに水面までさかのぼった位置(網目の画像の座標)
vec2 surfCoord(vec3 wp) { return wp.xz + uSunW.xz / uSunW.y * (uSurfY - wp.y); }
float caustLod(vec3 wp, float lod) {
  float D = uSurfY - uFloorY, below = uSurfY - wp.y;
  float l = clamp((1.0 - below / D) * 5.0, 0.0, 6.0) + lod;      // 水面に近いほどぼける
  return textureLod(uCaust, surfCoord(wp) / uTileL, l).r;
}
#ifdef CAUST_FRAG
// 画面の上の大きさで縮小版を選ぶ(遠くのちらつきを防ぐ)+ 水面に近いほどぼかす
vec3 caustAt(vec3 wp, float lod) {
  float D = uSurfY - uFloorY, below = max(uSurfY - wp.y, 0.0);
  vec2 c = surfCoord(wp);
  float l = clamp((1.0 - below / D) * 5.0, 0.0, 6.0) + lod;
  vec2 dd = normalize(uSunW.xz + vec2(0.31, 0.17)) * uDisp * below / uTileL;   // 色の分かれ(虹色のにじみ)
  vec2 cu = c / uTileL;
  vec3 k = vec3(texture(uCaust, cu + dd, l).r, texture(uCaust, cu, l).r, texture(uCaust, cu - dd, l).r);
  float far = smoothstep(8.0, 30.0, length(wp - cameraPosition));
  return mix(vec3(1.0), k, uCaustStr * (1.0 - far * 0.55)) * cloudAt(c);
}
#endif
// その向きに見える、果てしない水の色
vec3 waterCol(vec3 dir) {
  vec3 c = mix(uWaterDeep, uWaterHor, smoothstep(-0.85, 0.05, dir.y));
  c = mix(c, uWaterUp, smoothstep(0.0, 0.85, dir.y));
  float s = max(dot(dir, uSunW), 0.0);
  c += uSunCol * uGlow * (pow(s, 5.0) * 0.07 + pow(s, 32.0) * 0.12);
  return c;
}
vec3 applyWater(vec3 col, vec3 wp) {
  vec3 d = wp - cameraPosition; float dist = length(d);
  vec3 T = exp(-uExt * dist);
  return col * T + waterCol(d / max(dist, 1e-4)) * (1.0 - T);
}
vec3 sunTrans(vec3 wp) { return exp(-uExt * max(uSurfY - wp.y, 0.0) / max(uSunW.y, 0.25)); }
vec3 ambAt(vec3 wp, vec3 n) { return mix(uAmbBot, uAmbTop, n.y * 0.5 + 0.5) * exp(-uExt * max(uSurfY - wp.y, 0.0) * 0.45); }
#ifdef CAUST_FRAG
vec3 lightAt(vec3 wp, vec3 n, float ao) {
  vec3 direct = uSunCol * sunTrans(wp) * max(dot(n, uSunW), 0.0) * caustAt(wp, 0.0);
  return direct + ambAt(wp, n) * ao;
}
#endif
`;

// ---- 光の網目: 水面の格子を屈折させて底へ移し、縮んだ面積ほど明るく ----
export const caustVert = /* glsl */`
${WAVE}
uniform vec3 uSunAir;      // 水面の上で光の来る向き
uniform vec3 uSunW;
uniform float uDepth, uTileL, uIor;
attribute vec2 aOff;       // 3×3 枚のずらし
varying vec2 vOld, vNew;
void main() {
  vec2 p = (position.xy + aOff) * uTileL;
  float h; vec2 g; waveAt(p, h, g);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 r = refract(-uSunAir, n, 1.0 / uIor);
  float d = uDepth - h;
  vec2 hit = p + r.xz * (d / max(-r.y, 0.05));
  vec2 c = hit + uSunW.xz / uSunW.y * uDepth;     // 平らな水なら c = p
  vOld = p; vNew = c;
  gl_Position = vec4(c / uTileL * 2.0 - 1.0, 0.0, 1.0);
}
`;
export const caustFrag = /* glsl */`
varying vec2 vOld, vNew;
void main() {
  vec2 ox = dFdx(vOld), oy = dFdy(vOld), nx = dFdx(vNew), ny = dFdy(vNew);
  float a0 = abs(ox.x * oy.y - ox.y * oy.x), a1 = abs(nx.x * ny.y - nx.y * ny.x);
  float k = a0 / max(a1, 1e-7);
  gl_FragColor = vec4(vec3(min(k, 24.0)), 1.0);
}
`;

// ---- 下から見た水面(スネルの窓) ----
export const surfVert = /* glsl */`
${WAVE}
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  float h; vec2 g; waveAt(w.xz, h, g);
  float fade = 1.0 - smoothstep(25.0, 60.0, length(w.xz - cameraPosition.xz));
  w.y += h * fade;
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const surfFrag = /* glsl */`
#define CAUST_FRAG
${WAVE}
${UW}
uniform vec3 uSunAir, uBodyCol, uSkyZen, uSkyHor;
uniform float uBody, uStars, uIor;
varying vec3 vW;
vec3 skyCol(vec3 d) {
  float e = max(d.y, 0.0);
  vec3 c = mix(uSkyHor, uSkyZen, pow(e, 0.55));
  float s = max(dot(d, uSunAir), 0.0);
  c += uBodyCol * (pow(s, 900.0) * 40.0 * uBody + pow(s, 60.0) * 0.6 + pow(s, 8.0) * 0.15);   // 光の円と、まわりのにじみ
  if (uStars > 0.0) {
    vec2 q = d.xz / (d.y + 0.35) * 38.0;
    float st = step(0.975, hash12(floor(q))) * smoothstep(0.42, 0.0, length(fract(q) - 0.5));
    c += vec3(0.85, 0.92, 1.0) * st * 0.05 * uStars;
  }
  return c;
}
void main() {
  float h; vec2 g; waveAt(vW.xz, h, g);
  float dist = length(vW - cameraPosition);
  float fade = 1.0 - smoothstep(18.0, 50.0, dist);
  // 細かいさざ波(見た目だけ。網目には入れない)
  vec2 q = vW.xz;
  vec2 rg = vec2(0.0);
  rg += vec2(0.8, 0.6) * cos(dot(q, vec2(0.8, 0.6)) * 21.0 - uWaveT * 14.0) * 0.012;
  rg += vec2(-0.5, 0.86) * cos(dot(q, vec2(-0.5, 0.86)) * 27.0 - uWaveT * 16.0 + 1.3) * 0.010;
  rg += vec2(0.97, -0.26) * cos(dot(q, vec2(0.97, -0.26)) * 34.0 - uWaveT * 18.0 + 2.1) * 0.008;
  rg += vec2(0.2, 0.98) * cos(dot(q, vec2(0.2, 0.98)) * 43.0 - uWaveT * 20.0 + 4.0) * 0.006;
  float rf = 1.0 - smoothstep(4.0, 16.0, dist);
  g += rg * rf;
  vec3 n = normalize(vec3(-g.x * fade, 1.0, -g.y * fade));   // 上向きの法線
  vec3 v = normalize(vW - cameraPosition);                     // 見上げる向き
  float cosI = clamp(dot(v, n), 0.0, 1.0);
  // 水 → 空気のフレネル(臨界角を超えると全反射)
  float sinT2 = uIor * uIor * (1.0 - cosI * cosI);
  float R = 1.0;
  vec3 col;
  // 全反射の鏡: 水の色に、明るい砂がうっすら映る
  vec3 rd = reflect(v, -n);
  vec3 refl = mix(waterCol(rd), uWaterHor, 0.5) * 0.9 + uSunCol * exp(-uExt * (uSurfY - uFloorY) * 2.2) * vec3(0.7, 0.9, 0.86) * 0.08 * smoothstep(-0.2, -0.75, rd.y);
  if (sinT2 < 1.0) {
    float cosT = sqrt(1.0 - sinT2);
    float rs = (uIor * cosI - cosT) / (uIor * cosI + cosT);
    float rp = (cosI - uIor * cosT) / (cosI + uIor * cosT);
    R = clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
    vec3 t = refract(v, -n, uIor);
    col = skyCol(normalize(t)) * (1.0 - R) + refl * R;
  } else {
    col = refl;
  }
  gl_FragColor = vec4(applyWater(col, vW), 1.0);
}
`;

// ---- 背景(どこまでも続く水) ----
export const bgVert = /* glsl */`
varying vec3 vD;
void main() { vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }
`;
export const bgFrag = /* glsl */`
${UW}
varying vec3 vD;
void main() { gl_FragColor = vec4(waterCol(normalize(vD)), 1.0); }
`;

// ---- 砂地 ----
export const sandVert = /* glsl */`
attribute vec3 color;
varying vec3 vW, vN, vC;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vC = color;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const sandFrag = /* glsl */`
#define CAUST_FRAG
${UW}
uniform vec3 uSand, uSandDark;
uniform float uRipL, uRipA;
varying vec3 vW, vN, vC;
void main() {
  vec2 p = vW.xz;
  // 砂紋: 向きと位相をノイズでゆがめた、片側が急な波形
  float ang = 0.35 + (vnoise(p * 0.045) - 0.5) * 1.1;
  vec2 dir = vec2(cos(ang), sin(ang));
  float ph = dot(p, dir) * 6.2831 / uRipL + vnoise(p * 0.32) * 7.0 + vnoise(p * 1.3) * 1.2;
  float aa = 1.0 - smoothstep(0.6, 2.2, fwidth(ph));   // 遠くでは消して、ちらつきを防ぐ
  float amp = uRipA * aa * (0.55 + 0.45 * vnoise(p * 0.21));
  float dr = cos(ph + 0.6 * sin(ph)) * (1.0 + 0.6 * cos(ph));
  vec3 n = normalize(vN + vec3(dir.x, 0.0, dir.y) * dr * amp * 0.55);
  // 粒: 細かい明るさのむら(遠くでは平均に)
  float gAA = 1.0 - smoothstep(0.004, 0.02, fwidth(p.x));
  float grain = (hash12(floor(p * 160.0)) - 0.5) * 0.16 * gAA + (vnoise(p * 3.0) - 0.5) * 0.1;
  vec3 alb = mix(uSand, uSandDark, clamp(vC.r, 0.0, 1.0)) * (1.0 + grain);
  alb *= 1.0 - 0.18 * (1.0 - (0.5 + 0.5 * sin(ph))) * aa;   // 砂紋の谷を少し暗く
  float ao = 1.0 - 0.55 * vC.g;
  vec3 col = alb * lightAt(vW, n, ao) * (1.0 - 0.35 * vC.g);
  gl_FragColor = vec4(applyWater(col, vW), 1.0);
}
`;

// ---- 岩 ----
export const rockVert = /* glsl */`
attribute vec3 color;
varying vec3 vW, vN, vC;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vC = color;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const rockFrag = /* glsl */`
#define CAUST_FRAG
${UW}
varying vec3 vW, vN, vC;
void main() {
  vec3 n = normalize(vN);
  // 細かい凹凸: 3方向のノイズの傾き
  vec3 pw = vW * 7.0; float e = 0.07;
  float b0 = vnoise(pw.xz + pw.y) + vnoise(pw.xy * 2.3) * 0.5;
  vec3 gb = vec3(vnoise(pw.xz + vec2(e, 0) + pw.y) - vnoise(pw.xz - vec2(e, 0) + pw.y), 0.0, vnoise(pw.xz + vec2(0, e) + pw.y) - vnoise(pw.xz - vec2(0, e) + pw.y));
  gb.y = (vnoise(pw.xy * 2.3 + vec2(0, e)) - vnoise(pw.xy * 2.3 - vec2(0, e))) * 0.5;
  n = normalize(n - gb * 2.4);
  float m = vnoise(vW.xz * 9.0 + vW.y * 7.0) * 0.5 + vnoise(vW.xy * 23.0) * 0.5;
  vec3 alb = vC * (0.7 + 0.5 * m) * (0.85 + 0.3 * b0);
  float ao = clamp(0.35 + 0.65 * smoothstep(-0.1, 0.5, vW.y - uFloorY + n.y * 0.25), 0.0, 1.0);
  vec3 col = alb * lightAt(vW, n, ao);
  gl_FragColor = vec4(applyWater(col, vW), 1.0);
}
`;

// ---- 海草: 根元は固く、先ほど流れに揺れる。光が透ける ----
export const grassVert = /* glsl */`
uniform float uTime, uSway;
uniform vec2 uCurrent;
attribute vec4 aBlade;     // x, z, 高さ, 幅
attribute vec4 aBlade2;    // y, 向き, 位相, 色味
varying vec3 vW, vN; varying float vT, vTint;
void main() {
  float t = uv.y;
  float rot = aBlade2.y, c = cos(rot), s = sin(rot);
  vec3 side = vec3(c, 0.0, s), face = vec3(-s, 0.0, c);
  float H = aBlade.z;
  float wv = sin(uTime * 0.9 + aBlade2.z + aBlade.x * 0.35) * 0.6 + sin(uTime * 1.7 + aBlade2.z * 1.7) * 0.25;
  vec2 bend = (uCurrent * (0.55 + 0.45 * sin(uTime * 0.23 + aBlade.x * 0.08)) + face.xz * wv * 0.5) * uSway;
  float b = t * t;
  vec3 p = vec3(aBlade.x, aBlade2.x, aBlade.y) + side * (position.x * aBlade.w * (1.0 - t * 0.55));
  vec2 off = bend * b * H * 1.6;
  float drop = dot(off, off) / max(H, 0.1) * 0.5 * t;
  p += vec3(off.x, t * H - drop, off.y);
  vW = p; vT = t; vTint = aBlade2.w;
  vN = normalize(face + vec3(0.0, 0.25, 0.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
export const grassFrag = /* glsl */`
#define CAUST_FRAG
${UW}
uniform vec3 uGrass, uTip;
varying vec3 vW, vN; varying float vT, vTint;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < 0.0) n = -n;
  vec3 alb = mix(uGrass * 0.55, uGrass, smoothstep(0.0, 0.5, vT));
  alb = mix(alb, uTip, smoothstep(0.55, 1.0, vT) * 0.7) * (0.8 + 0.4 * vTint);
  vec3 sun = uSunCol * sunTrans(vW) * caustAt(vW, 0.5);
  vec3 lit = sun * (max(dot(n, uSunW), 0.0) * 0.7 + 0.25)
           + sun * pow(max(dot(-v, uSunW), 0.0), 3.0) * 0.8 * vec3(0.8, 1.0, 0.5)   // 光が透ける
           + ambAt(vW, n) * (0.45 + 0.55 * vT);
  gl_FragColor = vec4(applyWater(alb * lit, vW), 1.0);
}
`;

// ---- 魚: 体軸に沿った波で泳ぐ。脇腹は銀色で、水と空を映して光る ----
export const fishVert = /* glsl */`
uniform float uTime;
attribute vec4 aFish;      // 位相, 尾の振りの速さ, 振れ幅, 体長
varying vec3 vW, vN, vL;
void main() {
  vec3 p = position;
  float body = clamp(0.5 - p.z, 0.0, 1.4);   // 頭 0 → 尾 1
  float w = 0.08 + body * body;
  float ph = p.z * 7.5 - aFish.y + aFish.x;
  float sx = sin(ph) * aFish.z * w;
  p.x += sx;
  vec3 nrm = normal; nrm.x -= cos(ph) * aFish.z * w * 7.5 * nrm.z;
  vL = position;
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normalize(nrm));
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
export const fishFrag = /* glsl */`
#define CAUST_FRAG
${UW}
uniform vec3 uBack, uBelly, uStripe;
uniform vec3 uSkyHor;
varying vec3 vW, vN, vL;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vW);
  if (dot(n, v) < -0.2) n = -n;
  float dors = smoothstep(-0.005, 0.045, vL.y);
  float stripe = smoothstep(0.012, 0.0, abs(vL.y - 0.012)) * step(-0.38, vL.z) * (1.0 - step(0.42, vL.z));
  vec3 alb = mix(uBelly, uBack, dors);
  alb = mix(alb, uStripe, stripe * 0.85);
  float fin = step(vL.z, -0.47);
  float eye = smoothstep(0.018, 0.012, length(vec2(vL.y - 0.012, vL.z - 0.38))) * step(0.03, abs(vL.x));
  // 銀: 映り込みが色になる。上を映すと明るい(スネルの窓)
  vec3 r = reflect(-v, n);
  vec3 env = waterCol(r) + uSunCol * sunTrans(vW) * 0.32 * smoothstep(0.55, 0.75, r.y);
  float metal = (1.0 - dors * 0.7) * (1.0 - fin) * 0.85;
  vec3 spec = uSunCol * sunTrans(vW) * pow(max(dot(r, uSunW), 0.0), 24.0) * 0.9 * caustAt(vW, 1.0);
  vec3 col = alb * lightAt(vW, n, 0.9) * (1.0 - metal * 0.6) + env * alb * metal * 1.4 + spec * metal;
  col = mix(col, vec3(0.01), eye);
  gl_FragColor = vec4(applyWater(col, vW), 1.0);
}
`;

// ---- 漂う粒と夜光虫 ----
export const moteVert = /* glsl */`
${UW}
uniform vec3 uBox;
uniform float uSize, uPx, uPlankton;
attribute vec4 aSeed;
varying float vB; varying vec3 vCol;
void main() {
  vec3 p = position + vec3(sin(uTime * 0.11 + aSeed.x * 6.28) * 0.35, uTime * 0.018 * (aSeed.y - 0.35), cos(uTime * 0.09 + aSeed.z * 6.28) * 0.35)
         + vec3(0.06, 0.0, 0.025) * uTime;
  vec3 rel = mod(p - cameraPosition + uBox * 0.5, uBox) - uBox * 0.5;
  vec3 wp = cameraPosition + rel;
  float edge = 1.0 - smoothstep(0.35, 0.5, max(abs(rel.x) / uBox.x, max(abs(rel.y) / uBox.y, abs(rel.z) / uBox.z)));
  float under = step(wp.y, uSurfY - 0.05) * step(uFloorY - 0.6, wp.y);
  float shaft = pow(caustLod(wp, 2.0), 1.6) * cloudAt(surfCoord(wp));
  vec3 lit = uSunCol * sunTrans(wp) * (0.06 + 0.5 * shaft) + ambAt(wp, vec3(0, 1, 0)) * 0.6;
  float dist = length(rel);
  vec3 T = exp(-uExt * dist);
  // 夜光虫: 粒の一部が青く明滅する
  float pk = step(aSeed.w, 0.3) * uPlankton;
  float pulse = pow(0.5 + 0.5 * sin(uTime * (0.4 + aSeed.y * 0.9) + aSeed.x * 40.0), 6.0);
  vCol = lit * T * 0.35 + vec3(0.25, 0.75, 1.0) * pk * pulse * 0.3 * T;
  vB = edge * under;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_PointSize = uSize * (0.6 + aSeed.z * 0.8) * (1.0 + pk * pulse * 1.5) * uPx / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}
`;
export const moteFrag = /* glsl */`
varying float vB; varying vec3 vCol;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vCol * a * a * vB, 1.0);
}
`;

// ---- 泡 ----
export const bubbleVert = /* glsl */`
${UW}
uniform float uPx;
attribute float aSize;
varying vec3 vCol; varying float vA;
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vec3 T = exp(-uExt * length(position - cameraPosition));
  vCol = (waterCol(vec3(0, 1, 0)) * 1.2 + uSunCol * sunTrans(position) * 0.35) * T;
  vA = aSize > 0.0 ? 1.0 : 0.0;
  gl_PointSize = aSize * uPx / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}
`;
export const bubbleFrag = /* glsl */`
varying vec3 vCol; varying float vA;
void main() {
  vec2 q = gl_PointCoord - 0.5; float d = length(q);
  if (d > 0.5 || vA < 0.5) discard;
  float rim = smoothstep(0.3, 0.48, d) * smoothstep(0.5, 0.47, d);
  float hi = smoothstep(0.12, 0.0, length(q - vec2(-0.16, -0.16)));
  gl_FragColor = vec4(vCol * (rim * 0.9 + hi * 1.6 + 0.06), 1.0);
}
`;
