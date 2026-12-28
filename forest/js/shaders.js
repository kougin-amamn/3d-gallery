// 木漏れ日の水中林: 共有の GLSL。設計は docs/design/forest.md
export const WAVE = /* glsl */`
uniform vec4 uWaves[12]; uniform float uWaveT, uWaveAmp;
void waveAt(vec2 p, out float h, out vec2 g) {
  h = 0.0; g = vec2(0.0);
  for (int i = 0; i < 12; i++) { vec4 w = uWaves[i]; float ph = dot(w.xy, p) - sqrt(98.1 * length(w.xy)) * uWaveT + w.w; float a = w.z * uWaveAmp; h += a * sin(ph); g += a * w.xy * cos(ph); }
}`;

// 水中の光: 木漏れ日のむら(uCanopy)× 波が集めた光(uCaust)× 影(uShadow)
export const LIGHT = /* glsl */`
uniform vec3 uSun, uSunCol, uAmbTop, uAmbBot, uPanel, uHaze, uExt;
uniform sampler2D uCaust, uCanopy, uShadow; uniform mat4 uShadowM; uniform float uWaterY, uTileL, uDepth;
float canopy(vec3 p) { vec2 q = p.xz - uSun.xz / uSun.y * p.y; return texture2D(uCanopy, vec2((q.x + 8.0) / 16.0, (6.0 - q.y) / 12.0)).r * 6.0; }
vec2 surfAt(vec3 p) { return (p.xz + uSun.xz / uSun.y * (uWaterY - p.y)) / uTileL; }
float caustLod(vec3 p, float lod) { float below = clamp((uWaterY - p.y) / uDepth, 0.0, 1.0); return textureLod(uCaust, surfAt(p), (1.0 - below) * 4.0 + lod).r; }
float shade1(vec3 p, float bias) { vec4 s = uShadowM * vec4(p, 1.0); return step(s.z - bias, textureLod(uShadow, s.xy, 0.0).r); }
vec3 haze(vec3 col, vec3 p) {
  vec3 d = p - cameraPosition; float L = length(d); vec3 T = exp(-uExt * L); d /= max(L, 1e-4);
  return col * T + uHaze * (0.55 + 0.75 * smoothstep(-0.5, 0.7, d.y) + 0.35 * max(-d.z, 0.0)) * (1.0 - T);
}
#ifdef FRAG
float shade(vec3 p, float bias) {
  vec4 s = uShadowM * vec4(p, 1.0); float z = s.z - bias, r = 0.0; vec2 px = vec2(1.0 / 2048.0);
  float a = 6.2832 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))); mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < 6; i++) { float f = float(i); vec2 o = vec2(cos(f * 2.4), sin(f * 2.4)) * sqrt((f + 0.5) / 6.0) * 3.2; r += step(z, textureLod(uShadow, s.xy + m * o * px, 0.0).r); }
  return r / 6.0;
}
float caust(vec3 p) { float below = clamp((uWaterY - p.y) / uDepth, 0.0, 1.0); return texture2D(uCaust, surfAt(p), (1.0 - below) * 4.0).r; }
vec3 sunAt(vec3 p, float bias) { return uSunCol * canopy(p) * (0.10 + 0.40 * caust(p) + 0.42 * min(caust(p) * caust(p), 6.0)) * shade(p, bias) * exp(-uExt * 0.45 * max(uWaterY - p.y, 0.0)); }
vec3 ambAt(vec3 p, vec3 n, float ao) {
  float back = max(dot(n, vec3(0.0, 0.25, -0.97)), 0.0);
  return (mix(uAmbBot, uAmbTop, n.y * 0.5 + 0.5) + uPanel * vec3(0.10, 0.30, 0.28) * back * smoothstep(3.0, -3.0, p.z)) * ao;
}
vec3 bump(vec3 n, vec3 p, float h, float k) {   // 高さの画面上の傾きから法線をずらす
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * k; vec3 r = abs(det) * n - g; float l = dot(r, r); return l > 1e-20 ? r / sqrt(l) : n;
}
#endif`;

export const NOISE = /* glsl */`
float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y); }`;

export const caustVert = /* glsl */`${WAVE}
uniform vec3 uSunAir, uSun; uniform float uDepth, uTileL, uIor; attribute vec2 aOff; varying vec2 vOld, vNew;
void main() {
  vec2 p = (position.xy + aOff) * uTileL; float h; vec2 g; waveAt(p, h, g);
  vec3 r = refract(-uSunAir, normalize(vec3(-g.x, 1.0, -g.y)), 1.0 / uIor);
  vec2 c = p + r.xz * ((uDepth - h * 0.0) / max(-r.y, 0.05)) + uSun.xz / uSun.y * uDepth;
  vOld = p; vNew = c; gl_Position = vec4(c / uTileL * 2.0 - 1.0, 0.0, 1.0);
}`;
export const caustFrag = /* glsl */`varying vec2 vOld, vNew;
void main() { vec2 a = dFdx(vOld), b = dFdy(vOld), c = dFdx(vNew), d = dFdy(vNew); gl_FragColor = vec4(vec3(min(abs(a.x * b.y - a.y * b.x) / max(abs(c.x * d.y - c.y * d.x), 1e-7), 14.0)), 1.0); }`;

// ---- 動かないもの: 砂と土、流木、石 ----
export const solidVert = /* glsl */`attribute vec4 aX; varying vec3 vW, vN; varying vec2 vU; varying vec4 vX;
void main() { vW = position; vN = normal; vU = uv; vX = aX; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const solidFrag = /* glsl */`
#define FRAG
${LIGHT}${NOISE}
uniform sampler2D uDetail, uGrain; varying vec3 vW, vN; varying vec2 vU; varying vec4 vX;
vec3 ramp4(float f, vec3 a, vec3 b, vec3 c, vec3 d, vec4 s) { return f < s.y ? mix(a, b, clamp((f - s.x) / (s.y - s.x), 0.0, 1.0)) : f < s.z ? mix(b, c, (f - s.y) / (s.z - s.y)) : mix(c, d, clamp((f - s.z) / (s.w - s.z), 0.0, 1.0)); }
void main() {
  vec3 n = normalize(vN + vec3(0.0, 1e-5, 0.0)), alb; float ao = pow(max(vX.x, 0.0), 0.62), dist = length(vW - cameraPosition), bias = 0.0016;
#if KIND == 0
  vec3 c1 = texture2D(uGrain, vW.xz * 0.92).rgb, c2 = texture2D(uGrain, vW.xz * 0.56 + 0.37).rgb;
  float s = smoothstep(0.44, 0.56, vX.y + (c2.r - 0.5) * 0.28 + (vn(vW.xz * 5.0) - 0.5) * 0.25);
  vec3 sand = mix(vec3(0.50, 0.42, 0.30), vec3(0.83, 0.77, 0.65), c1.g) * (0.72 + 0.34 * c1.r); sand = mix(sand, vec3(0.42, 0.34, 0.22), 0.42 * vn(vW.xz * 2.3));
  vec3 soil = mix(vec3(0.012, 0.009, 0.007), vec3(0.05, 0.036, 0.025), c2.g) * (0.4 + c2.r);
  alb = mix(soil, sand, s); float h = mix(c2.r * 0.030, c1.r * 0.012, s);
  n = bump(n, vW, h, 0.9 * smoothstep(7.0, 1.5, dist)); ao = mix(ao, sqrt(max(ao, 0.0)), s);
#elif KIND == 1
  float f = texture2D(uDetail, vU).r, b = texture2D(uDetail, vW.xz * 0.21 + vW.y * 0.17).b;
  alb = ramp4(0.5 + (f - 0.5) * 0.95, vec3(0.012, 0.007, 0.004), vec3(0.055, 0.030, 0.016), vec3(0.13, 0.075, 0.040), vec3(0.24, 0.155, 0.09), vec4(0.24, 0.47, 0.63, 0.86));
  alb = mix(alb, vec3(0.05, 0.045, 0.02), b * 0.45); n = bump(n, vW, f * 0.03, 1.0);
  float m = smoothstep(0.45, 0.8, vX.y + (b - 0.5) * 0.8); alb = mix(alb, vec3(0.045, 0.115, 0.014) * (0.5 + f), m * 0.85);
#else
  vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; float f = texture2D(uDetail, vW.zy * 0.55).g * w.x + texture2D(uDetail, vW.xz * 0.55).g * w.y + texture2D(uDetail, vW.xy * 0.55).g * w.z;
  alb = ramp4(f, vec3(0.03, 0.036, 0.04), vec3(0.085, 0.098, 0.103), vec3(0.20, 0.215, 0.21), vec3(0.40, 0.41, 0.38), vec4(0.2, 0.46, 0.64, 0.92)); n = bump(n, vW, f * 0.05, 1.0);
  float m = smoothstep(0.35, 0.75, vX.y + (f - 0.5) * 0.7); alb = mix(alb, vec3(0.05, 0.12, 0.014) * (0.55 + f), m * 0.85);
#endif
  vec3 v = normalize(cameraPosition - vW), sun = sunAt(vW + n * 0.02, bias); float nl = max(dot(n, uSun), 0.0);
  vec3 col = alb * (sun * nl + ambAt(vW, n, ao)) + sun * nl * 0.05 * pow(max(dot(n, normalize(v + uSun)), 0.0), 26.0);
  gl_FragColor = vec4(haze(col, vW), 1.0);
}`;

// ---- 草: 株の配置は Blender と同じ。高いところほど揺れる ----
export const plantVert = /* glsl */`
attribute vec4 iP, iQ, iE; uniform float uTime, uSway, uHeight, uGrow; varying vec3 vW, vN; varying vec2 vU; varying vec2 vR;
vec3 rot(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
void main() {
  vec3 q = rot(iQ, position * iP.w * uGrow); float k = clamp(position.y / uHeight, 0.0, 1.0);
  float a = uTime * 0.8 - iP.x * 1.1 + iP.z * 0.7, b = uTime * 1.9 + iP.x * 3.1 - iP.z * 4.3 + position.y * 1.6;
  vec2 s = vec2(sin(a - position.y * 0.5) + 0.35 * sin(b), 0.5 * sin(uTime * 1.3 + iP.x * 2.0 - position.y * 0.7)) * uSway * k * (0.35 + k);
  q.xz += s; q.y -= dot(s, s) * 0.5;
  vW = q + iP.xyz; vN = normalize(rot(iQ, normal)); vU = uv; vR = vec2(mix(iE.y, iE.z, k), iE.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const plantFrag = /* glsl */`
#define FRAG
${LIGHT}${NOISE}
uniform vec3 uA, uB, uTip; uniform float uTrans, uVein, uSoft; varying vec3 vW, vN; varying vec2 vU; varying vec2 vR;
void main() {
  vec3 n = normalize(vN + vec3(0.0, 1e-5, 0.0)), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n; n = normalize(mix(n, vec3(0.0, 1.0, 0.0), uSoft));
  float f = clamp(vR.y * 0.6 + vn(vW.xz * 2.2 + vW.y) * 0.5, 0.0, 1.0);
  vec3 c = mix(mix(uA, uB, f), uTip, pow(clamp(vU.y, 0.0, 1.0), 2.2)) * (0.75 + 0.5 * vR.y);
  if (uVein > 0.0) { float d = abs(vU.x - 0.5), mid = max(1.0 - d * 24.0, 0.0); c = mix(c, vec3(0.45, 0.6, 0.18), mid * 0.35 * uVein); c *= 1.0 + 0.10 * uVein * sin((vU.y - d * 0.7) * 70.0); }
  float ao = pow(max(vR.x, 0.0), 0.6); vec3 sun = sunAt(vW, 0.0024); float nl = dot(n, uSun);
  vec3 tc = mix(c * 1.25, vec3(0.62, 0.90, 0.07), 0.34 * smoothstep(-0.02, 0.05, c.g - c.r)) * 1.05;
  vec3 col = c * (1.0 - uTrans) * sun * max(nl, 0.0) + tc * uTrans * sun * (max(-nl, 0.0) + 0.35 * max(nl, 0.0) + 0.25 * pow(max(dot(-v, uSun), 0.0), 3.0)) + c * ambAt(vW, n, ao) * 1.6;
  col += sun * 0.06 * pow(max(dot(n, normalize(v + uSun)), 0.0), 34.0);
  gl_FragColor = vec4(haze(col, vW), 1.0);
}`;

export const pebbleFrag = /* glsl */`
#define FRAG
${LIGHT}
varying vec3 vW, vN; varying vec2 vU; varying vec2 vR;
void main() { vec3 n = normalize(vN); float r = vR.y;
  vec3 a = r < 0.35 ? mix(vec3(0.06, 0.055, 0.05), vec3(0.2, 0.16, 0.12), r / 0.35) : r < 0.65 ? mix(vec3(0.2, 0.16, 0.12), vec3(0.42, 0.36, 0.28), (r - 0.35) / 0.3) : mix(vec3(0.42, 0.36, 0.28), vec3(0.68, 0.62, 0.52), (r - 0.65) / 0.35);
  gl_FragColor = vec4(haze(a * (sunAt(vW, 0.002) * max(dot(n, uSun), 0.0) + ambAt(vW, n, pow(max(vR.x, 0.0), 0.6))), vW), 1.0); }`;

// ---- 魚: 背骨に沿った波で泳ぐ ----
export const fishVert = /* glsl */`
attribute vec4 aX, iA, iB; uniform vec2 uSpine; uniform float uBend; varying vec3 vW, vN; varying vec2 vU; varying vec4 vX;
void main() {
  vec3 p = position, n = normal; float s = clamp(uSpine.x - p.x * uSpine.y, 0.0, 1.6), w = pow(s, 1.6) * uBend / uSpine.y, ph = s * 4.2 - iB.w;
  p.z += w * sin(ph); n.x += n.z * w * 4.2 * cos(ph) * uSpine.y;
  vec3 x = normalize(iB.xyz), z = normalize(cross(x, vec3(0.0, 1.0, 0.0))), y = cross(z, x); mat3 R = mat3(x, y, z);
  vW = R * (p * iA.w) + iA.xyz; vN = normalize(R * n); vU = uv; vX = aX; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const fishFrag = /* glsl */`
#define FRAG
${LIGHT}
uniform sampler2D uTex, uMask; uniform vec3 uIris; uniform float uEmit; varying vec3 vW, vN; varying vec2 vU; varying vec4 vX;
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n;
  vec3 sun = sunAt(vW, 0.004), r = reflect(-v, n); float part = vX.w * 2.0, nl = max(dot(n, uSun), 0.0);
  vec3 env = mix(uHaze * 0.7, uAmbTop * 1.5 + uSunCol * 0.05, smoothstep(-0.3, 0.9, r.y));
#ifdef FIN
  vec3 c = pow(texture2D(uTex, vU).rgb, vec3(2.2)); float ray = pow(abs(cos(vX.x * 40.0 * 3.14159)), 6.0), aa = fwidth(vX.x * 40.0); ray = mix(ray, 0.31, smoothstep(0.25, 0.8, aa));
  float a = clamp((0.56 + 0.5 * ray) * vX.z * 1.5 * (1.15 - 0.55 * vX.y), 0.0, 0.95);
  vec3 col = c * (sun * (0.35 + 0.35 * nl) + ambAt(vW, n, 1.0) * 1.2);
  gl_FragColor = vec4(haze(col, vW), a);
#else
  vec3 col;
  if (part > 1.5) {
    float e = vX.x * 40.0; vec3 c = e < 0.47 ? vec3(0.003) : mix(uIris, uIris * 0.5, smoothstep(0.6, 1.0, e));
    col = c * (sun * nl + ambAt(vW, n, 1.0) * 1.3) + env * 0.10 + sun * 0.8 * pow(max(dot(r, uSun), 0.0), 60.0);
  } else {
    vec3 c = pow(texture2D(uTex, vU).rgb, vec3(2.2)); vec2 m = texture2D(uMask, vU).rg; float metal = m.r * 0.62, fr = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    col = c * (1.0 - metal) * (sun * nl + ambAt(vW, n, 1.0) * 1.3) + c * metal * (env * vec3(1.35, 1.2, 1.05) + sun * (0.35 * nl + 1.6 * pow(max(dot(r, uSun), 0.0), 7.0)));
    col += (env * (0.04 + 0.4 * fr)) + sun * 0.22 * pow(max(dot(r, uSun), 0.0), 40.0) + c * m.g * uEmit * (0.45 + 0.55 * clamp(dot(uAmbTop, vec3(1.2)), 0.0, 1.0));
  }
  gl_FragColor = vec4(haze(col, vW), 1.0);
#endif
}`;

// ---- 奥の光る面と、左右の壁 ----
export const wallVert = /* glsl */`varying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const wallFrag = /* glsl */`
#define FRAG
${LIGHT}
uniform float uSide; varying vec3 vW;
void main() {
  float r = length(vec2((vW.x - 0.25) / 4.4, (vW.y - 3.7) / 2.9)); if (uSide > 0.5) r = 0.75 + (3.0 - vW.z) * -0.02 + (vW.z + 3.0) * 0.06;
  vec3 a = vec3(0.50, 0.92, 0.80), b = vec3(0.16, 0.52, 0.50), c = vec3(0.03, 0.17, 0.19), d = vec3(0.006, 0.04, 0.055);
  vec3 k = r < 0.35 ? mix(a, b, r / 0.35) : r < 0.7 ? mix(b, c, (r - 0.35) / 0.35) : mix(c, d, clamp((r - 0.7) / 0.3, 0.0, 1.0));
  gl_FragColor = vec4(haze(k * uPanel, vW), 1.0);
}`;

// ---- 下から見た水面: 浅い角度では鏡になり、森と魚が映る ----
export const surfVert = /* glsl */`${WAVE}
uniform mat4 uReflM; varying vec3 vW; varying vec4 vR;
void main() { vec3 p = position; float h; vec2 g; waveAt(p.xz, h, g); vR = uReflM * vec4(p, 1.0); p.y += h; vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
export const surfFrag = /* glsl */`
#define FRAG
${WAVE}${LIGHT}
uniform sampler2D uRefl; uniform float uHasRefl, uIor; varying vec3 vW; varying vec4 vR;
void main() {
  float h; vec2 g; waveAt(vW.xz, h, g); vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), v = normalize(vW - cameraPosition), rd = reflect(v, -n);
  float ci = clamp(dot(v, n), 0.0, 1.0), s2 = uIor * uIor * (1.0 - ci * ci), R = 1.0;
  vec3 fake = mix(vec3(0.05, 0.13, 0.05), uPanel * vec3(0.16, 0.45, 0.42), smoothstep(-0.75, -0.1, rd.y) * smoothstep(0.2, -0.8, rd.z)) * 0.7 + uHaze * 0.35;
  vec3 mir = fake; if (uHasRefl > 0.5) { vec2 q = vR.xy / vR.w + vec2(-g.x, g.y) * 0.16; mir = texture2D(uRefl, clamp(q, 0.002, 0.998)).rgb; }
  vec3 col = mir;
  if (s2 < 1.0) { float ct = sqrt(1.0 - s2), rs = (uIor * ci - ct) / (uIor * ci + ct), rp = (ci - uIor * ct) / (ci + uIor * ct); R = clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
    vec3 t = refract(v, -n, uIor), air = normalize(vec3(uSun.x * 1.333, 0.8, uSun.z * 1.333));
    vec3 sky = uAmbTop * vec3(0.55, 0.85, 0.85) * (0.35 + 0.9 * t.y * t.y) + uSunCol * (0.012 + 0.16 * pow(max(dot(t, air), 0.0), 10.0) + 2.4 * pow(max(dot(t, air), 0.0), 320.0)); col = mix(sky, mir, R); }
  gl_FragColor = vec4(haze(col, vW), 1.0);
}`;

// ---- 泡と漂う粒 ----
export const pointVert = /* glsl */`${LIGHT}
attribute vec4 aS; uniform float uTime, uPx, uRise; varying vec3 vC; varying float vA;
void main() {
  vec3 p = position;
  if (uRise > 0.5) { float H = uWaterY - 0.06 - p.y; p.y += mod(aS.x * H + uTime * (0.75 + 8.0 * aS.w), H); p.x += sin(p.y * 5.0 + aS.y * 6.28) * 0.05 + (aS.y - 0.5) * 0.08; p.z += cos(p.y * 4.0 + aS.z * 6.28) * 0.05; }
  else p += vec3(sin(uTime * 0.23 + aS.x * 6.28), sin(uTime * 0.17 + aS.y * 6.28), cos(uTime * 0.2 + aS.z * 6.28)) * 0.16;
  vec4 mv = viewMatrix * vec4(p, 1.0); float d = length(mv.xyz); vec3 T = exp(-uExt * d);
  float lit = canopy(p) * (0.2 + 0.8 * caustLod(p, 1.0)) * shade1(p, 0.004);
  vC = (uSunCol * lit * (uRise > 0.5 ? 0.16 : 0.10) + uAmbTop * (uRise > 0.5 ? 0.55 : 0.20)) * T; vA = smoothstep(0.6, 1.3, d);
  float px = aS.w * uPx * 2.0 / max(-mv.z, 0.05); vA *= min(1.0, px / 1.6) ; gl_PointSize = clamp(px, 1.6, 46.0); gl_Position = projectionMatrix * mv;
}`;
export const pointFrag = /* glsl */`uniform float uRise; varying vec3 vC; varying float vA;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q); if (r > 1.0) discard; float a;
  if (uRise > 0.5) a = 0.10 + 0.55 * smoothstep(0.62, 0.95, r) * (1.0 - smoothstep(0.93, 1.0, r)) + 1.6 * (1.0 - smoothstep(0.0, 0.26, length(q - vec2(-0.32, -0.38)))); else a = (1.0 - r) * (1.0 - r);
  gl_FragColor = vec4(vC * a * vA, 1.0); }`;

// ---- 後処理 ----
export const quadVert = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const shaftFrag = /* glsl */`${LIGHT}
uniform sampler2D tDepth; uniform mat4 uInvPV; uniform vec3 uCam; uniform float uDensity, uG, uMax, uFrame; varying vec2 vUv;
void main() {
  float z = texture2D(tDepth, vUv).r; vec4 w = uInvPV * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0); vec3 d = w.xyz / w.w - uCam; float L = length(d); d /= L; L = min(L, uMax);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFrame * 5.588, vec2(0.06711056, 0.00583715)))), dt = L / float(STEPS); vec3 acc = vec3(0.0);
  for (int i = 0; i < STEPS; i++) { float t = (float(i) + j) * dt; vec3 p = uCam + d * t; if (p.y > uWaterY) break; acc += canopy(p) * (0.25 + 0.8 * caustLod(p, 1.6)) * shade1(p, 0.004) * exp(-uExt * t); }
  float c = dot(d, uSun), ph = (1.0 - uG * uG) / pow(1.0 + uG * uG - 2.0 * uG * c, 1.5) * 0.25;
  gl_FragColor = vec4(uSunCol * vec3(0.72, 1.0, 0.94) * acc * dt * uDensity * ph, L);
}`;
export const blurFrag = /* glsl */`uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main() { vec4 c = texture2D(tSrc, vUv); vec3 s = c.rgb * 0.24; float W = 0.24;
  for (int i = 1; i <= 4; i++) { float f = float(i), g = exp(-f * f / 7.0) * 0.24; for (int k = 0; k < 2; k++) { vec4 q = texture2D(tSrc, vUv + uDir * f * (k == 0 ? 1.0 : -1.0)); float w = g * exp(-abs(q.a - c.a) * 1.2); s += q.rgb * w; W += w; } }
  gl_FragColor = vec4(s / W, c.a); }`;
export const downFrag = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uPre; varying vec2 vUv;
void main() { vec3 s = (texture2D(tSrc, vUv + uTexel * vec2(-1, -1)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1, -1)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1, 1)).rgb + texture2D(tSrc, vUv + uTexel).rgb) * 0.25;
  if (uPre > 0.0) { s = min(max(s, 0.0), 20.0); if (!(s.r + s.g + s.b >= 0.0)) s = vec3(0.0); float l = max(s.r, max(s.g, s.b)); s *= max(l - uPre, 0.0) / max(l, 1e-4); } gl_FragColor = vec4(s, 1.0); }`;
export const upFrag = /* glsl */`uniform sampler2D tSrc, tBase; uniform vec2 uTexel; varying vec2 vUv;
void main() { vec3 s = texture2D(tSrc, vUv).rgb * 4.0; for (int i = -1; i <= 1; i += 2) for (int j = -1; j <= 1; j += 2) s += texture2D(tSrc, vUv + uTexel * vec2(i, j)).rgb; gl_FragColor = vec4(texture2D(tBase, vUv).rgb + s / 8.0, 1.0); }`;
export const compFrag = /* glsl */`uniform sampler2D tScene, tShaft, tBloom; uniform float uExposure, uBloom, uAspect; varying vec2 vUv;
vec3 agx(vec3 c) {   // Blender と同じ AgX(中くらいのコントラスト)
  const mat3 A = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
  const mat3 B = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
  const mat3 S = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956), R = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
  c = A * (S * c); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); vec3 x2 = c * c, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(vec3(l) + 1.34 * (pow(max(c, 0.0), vec3(1.26)) * 1.07 - l), 0.0);
  c = R * pow(max(B * c, 0.0), vec3(2.2)); return clamp(c, 0.0, 1.0);
}
void main() {
  vec3 c = max(texture2D(tScene, vUv).rgb, 0.0) + texture2D(tShaft, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom; if (!(c.r + c.g + c.b >= 0.0)) c = vec3(0.0);
  vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0); c *= 1.0 - 0.30 * smoothstep(0.25, 1.0, dot(q, q) * 1.5);
  c = agx(c * uExposure); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; gl_FragColor = vec4(c, 1.0);
}`;
