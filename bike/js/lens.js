// 灯火のレンズ(全車共通): 表の刻み → 奥の反射板・電球・LED を、画像を使わず計算で描く。車種ごとの値は data/lens.json
// 視線をレンズの中へ曲げて奥の面との交点を求めるので、見る向きを変えると中身が奥行きをもって動く
import * as THREE from 'three';

const RIB = { none: 0, flute: 1, bar: 2, grid: 3, ray: 4, ring: 5 }, KIND = { bowl: 0, projector: 1 };
const FADE = 'float fade_(float x) { return 1. - smoothstep(.22, .55, fwidth(x)); }';
const LIB = `
varying vec2 vLq, vLh; varying vec3 vLu, vLv; uniform vec3 lTint, lBulbC; uniform vec4 lRib, lCell, lLed, lBulb, lBase;
float lHash(vec2 p) { p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
${FADE}
vec3 lEnv(vec3 d, float rough) {
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    return textureCubeUV(envMap, envMapRotation * inverseTransformDirection(d, viewMatrix), rough).rgb * envMapIntensity;
  #else
    return vec3(.3);
  #endif
}`;
const BODY = `
{ vec3 U = normalize(vLu), V = normalize(vLv), N = normalize(cross(U, V)), E = normalize(vViewPosition); vec2 p = vLq, g = vec2(0.); float ribs = lRib.y, amp = lRib.z;
  // 表の刻み: 1 縦、2 横、3 格子、4 放射、5 輪
  if (lRib.x > .5) { float a = 6.2832; vec2 s = p / ribs;
    if (lRib.x < 1.5) g.x = sin(s.x * a) * fade_(s.x); else if (lRib.x < 2.5) g.y = sin(s.y * a) * fade_(s.y); else if (lRib.x < 3.5) g = sin(s * a) * vec2(fade_(s.x), fade_(s.y));
    else { float r = max(length(p), 1e-4); vec2 o = p / r; if (lRib.x < 4.5) { float t = atan(p.y, p.x) / a * ribs; g = vec2(-o.y, o.x) * sin(t * a) * fade_(t) * smoothstep(.12, .3, r / max(vLh.x, vLh.y)); } else g = o * sin(r / ribs * a) * fade_(r / ribs); }
    // lRib.w: 横に区切る段(丸いライトの、段ごとに刻みが変わるガラス)
    if (lRib.w > 0.) { float b = p.y / lRib.w, k = floor(b); g.x *= .45 + .9 * lHash(vec2(k, 3.)); float line = abs(fract(b) - .5) * 2.; g.y += smoothstep(.86, .97, line) * (fract(b) > .5 ? 1. : -1.) * fade_(b) * .9; g.y -= (lHash(vec2(k, 7.)) - .5) * .5; }
    g *= amp; }
  vec2 t = vec2(dot(-E, U), dot(-E, V)) / 1.45 - g * .42; float dz = sqrt(max(.12, 1. - dot(t, t))), D = lBase.x; vec3 seen = vec3(0.); float shine = 0.;
  if (lBase.w > .5) {      // 投光レンズ: 丸い凸レンズ越しに、上下左右が逆の景色と奥の暗がりが見える
    vec2 e = p / vLh; float r = length(e); vec3 n = normalize(vec3(e * 1.05, sqrt(max(.05, 1.1 - r * r)))); vec2 b = vec2(dot(-E, U), dot(-E, V)) - e * 1.15; vec3 R = normalize(vec3(-b.x * .8, -b.y * .9 + .1, .75));
    seen = lEnv(normalize(U * R.x + V * R.y + N * R.z), .22) * .13 * (1. - smoothstep(.55, .92, r)); float moon = smoothstep(.70, .80, r) * (1. - smoothstep(.86, .92, r)); seen += lEnv(normalize(U * e.x * .6 - V * e.y * .4 + N * .7), .1) * moon * (.12 + 1.1 * smoothstep(-.1, -.8, e.y)); seen *= lBase.y; seen += lEnv(reflect(-E, normalize(U * e.x + V * e.y + N * .5)), .12) * smoothstep(.925, .95, r) * .7;
    shine = (1. - smoothstep(.30, .95, r)) * 1.5 + moon * .5; normal = normalize(U * n.x + V * n.y + N * n.z);
  } else {
    vec2 q = p + t / dz * D, e = q / vLh; float wall = max(abs(e.x), abs(e.y)); if (lCell.w > .5) wall = length(e); vec2 qq = clamp(q, -vLh, vLh); float inside = 1. - smoothstep(.96, 1.10, wall);
    vec3 nb = vec3(-qq / vLh * lBase.z, 1.); float seam = 0., tone = 1., lit = 1.;
    if (lCell.x > 0. && lCell2.w > .95) {      // 大きさのそろわない面を寄せ集めた反射板
      vec2 c = qq / lCell.xy, i0 = floor(c), id = i0, off = vec2(0.); float d1 = 9., d2 = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 k = i0 + vec2(x, y), o = k + .5 + (vec2(lHash(k + 3.), lHash(k + 41.)) - .5) * .85 - c; float d = dot(o, o); if (d < d1) { d2 = d1; d1 = d; id = k; off = o; } else if (d < d2) d2 = d; }
      vec2 w = fwidth(c); nb.xy += (vec2(lHash(id), lHash(id + 17.)) - .5) * lCell.z + off * lCell.z * .5; seam = (1. - smoothstep(.02, .06 + max(w.x, w.y) * 1.5, sqrt(d2) - sqrt(d1))) * .4 * (1. - smoothstep(.2, .6, max(w.x, w.y))); tone = .65 + .7 * lHash(id + 5.); lit = (.45 + 1.1 * lHash(id + 9.)) * (1. - .6 * seam);
    } else if (lCell.x > 0.) { vec2 c = qq / lCell.xy; c.x += (lHash(vec2(floor(c.y), 31.)) - .5) * lCell2.w * 1.3; vec2 id = floor(c), f = fract(c) - .5, h = (vec2(lHash(id), lHash(id + 17.)) - .5) * lCell2.w; nb.xy += h * lCell.z - f * lCell.z * .9; vec2 w = fwidth(c); seam = max(smoothstep(.5 - .03 - w.x, .5 - w.x * .3, abs(f.x)), smoothstep(.5 - .03 - w.y, .5 - w.y * .3, abs(f.y))) * (1. - smoothstep(.3, .8, max(w.x, w.y))); tone = 1. + (.55 * lHash(id + 5.) - .28) * lCell2.w; float fine = 1. - smoothstep(.3, .8, max(w.x, w.y)); lit = mix(1., .55 + .9 * lHash(id + 9.), lCell2.w) * (1. - 1.5 * dot(f, f) * fine) * (1. - .5 * seam); }
    vec3 R = reflect(vec3(t, -dz), normalize(nb)); float twice = R.z < .05 ? .35 : 1.; R.z = max(abs(R.z), .05); seen = lEnv(normalize(U * R.x + V * R.y + N * R.z), .10) * tone * twice * (1. - .6 * seam) * mix(.16, 1., inside) * lBase.y * (1. - .35 * smoothstep(.55, 1., wall));
    float lum = dot(seen, vec3(.3, .59, .11)); seen = mix(vec3(lum), seen, .45); shine = .42 * lit * exp(-dot(e, e) * 1.1) * inside;
    if (lLed.x > 0.) {      // LED: 粒の数と間隔。縁の輪・小さなレンズ・中心の素子
      vec2 n = lLed.xy, pitch = lLed.zw, c = q / pitch + n * .5, id = floor(c), f = (fract(c) - .5) * pitch; float rr = min(pitch.x, pitch.y) * .40, r = length(f) / rr, in_ = step(0., id.x) * step(id.x, n.x - 1.) * step(0., id.y) * step(id.y, n.y - 1.);
      if (in_ > .5) { vec3 ln = normalize(vec3(f / rr * .9, .6)); vec3 cup = lEnv(normalize(U * ln.x + V * ln.y + N * ln.z), .12); seen = mix(seen, cup * .85, (1. - smoothstep(.92, 1., r)) * .9); seen *= 1. - .75 * smoothstep(.80, .88, r) * (1. - smoothstep(.95, 1.02, r)); seen = mix(seen, vec3(.42, .40, .24), 1. - smoothstep(.16, .22, r)); shine = shine * .35 + exp(-r * r * 2.2) * 1.9; }
    }
    if (lBulb.x > 0.) {      // 電球: 反射板の手前に浮かぶ玉。lBulb = 半径、縦の位置、奥行きの割合、かさ(1 なら銀の覆い)
      vec2 b = (p + t / dz * D * lBulb.z - vec2(0., lBulb.y)) / lBulb.x; float r = length(b); vec3 bn = normalize(vec3(b, sqrt(max(.02, 1. - r * r)))); vec3 ball = lEnv(reflect(-E, normalize(U * bn.x + V * bn.y + N * bn.z)), .08);
      float on_ = 1. - smoothstep(.94, 1.02, r); vec3 glassy = lBulb.w > .5 ? ball * .8 : lBulbC * (.25 * dot(ball, vec3(.33)) + .18) * (.55 + .45 * bn.z) + ball * .16; seen = mix(seen, glassy, on_); seen *= 1. - .45 * (1. - smoothstep(1., 1.5, r)) * (1. - on_); shine += exp(-r * r * .55) * 1.6 * (lBulb.w > .5 ? .55 : 1.);
    }
  }
  normal = normalize(normal + (U * g.x + V * g.y) * .55); diffuseColor.rgb = lTint * lCell2.x; metalnessFactor = 0.; roughnessFactor = lCell2.y; seen /= 1. + .7 * max(emissive.r, max(emissive.g, emissive.b));      // 点くと、昼の映り込みは光に負けて色がはっきり出る
  totalEmissiveRadiance = emissive * shine * lCell2.z + seen * lTint; }
#include <lights_physical_fragment>`;

function frames(mesh, split) {      // レンズの面ごとに、中心・右・上・広さを頂点に持たせる
  const g = mesh.geometry; if (g.attributes.lq) return; const P = g.attributes.position, n = P.count, ix = g.index, s = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x, T = (ix ? ix.count : n) / 3, at = (k) => (ix ? ix.getX(k) : k), v = (i, o) => o.fromBufferAttribute(P, i).multiplyScalar(s);
  const root = Array.from({ length: n }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  if (split) { const seen = new Map(), a = new THREE.Vector3(); for (let i = 0; i < n; i++) { v(i, a); const k = [a.x, a.y, a.z].map((x) => Math.round(x * 2e4)).join(); if (seen.has(k)) root[find(i)] = find(seen.get(k)); else seen.set(k, i); } for (let t = 0; t < T; t++) { const r = find(at(t * 3)); root[find(at(t * 3 + 1))] = r; root[find(at(t * 3 + 2))] = r; } }
  const G = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), of = (i) => split ? find(i) : 0; for (let i = 0; i < n; i++) { const k = of(i); if (!G.has(k)) G.set(k, { n: new THREE.Vector3(), i: [] }); G.get(k).i.push(i); }
  for (let t = 0; t < T; t++) { v(at(t * 3), a); v(at(t * 3 + 1), b); v(at(t * 3 + 2), c); G.get(of(at(t * 3))).n.add(b.sub(a).cross(c.sub(a))); }
  const lq = new Float32Array(n * 2), lh = new Float32Array(n * 2), lu = new Float32Array(n * 3), lv = new Float32Array(n * 3);
  for (const o of G.values()) {
    const N = o.n.length() > 1e-9 ? o.n.normalize() : o.n.set(0, 0, 1), U = new THREE.Vector3(0, 1, 0).cross(N); if (U.length() < .2) U.set(1, 0, 0); U.normalize(); const V = N.clone().cross(U).normalize(), m = [9, 9, -9, -9]; for (const i of o.i) { v(i, a); const x = a.dot(U), y = a.dot(V); m[0] = Math.min(m[0], x); m[1] = Math.min(m[1], y); m[2] = Math.max(m[2], x); m[3] = Math.max(m[3], y); }
    for (const i of o.i) { v(i, a); lq.set([a.dot(U) - (m[0] + m[2]) / 2, a.dot(V) - (m[1] + m[3]) / 2], i * 2); lh.set([(m[2] - m[0]) / 2, (m[3] - m[1]) / 2], i * 2); U.toArray(lu, i * 3); V.toArray(lv, i * 3); }
  }
  for (const [k, x, z] of [['lq', lq, 2], ['lh', lh, 2], ['lu', lu, 3], ['lv', lv, 3]]) g.setAttribute(k, new THREE.BufferAttribute(x, z));
}

function dress(m, c) {
  const four = (...x) => ({ value: new THREE.Vector4(...x) }), led = c.led ?? [0, 0, 1, 1], u = { lTint: { value: new THREE.Color(c.tint ?? '#f4f6f8') }, lBulbC: { value: new THREE.Color(c.bulbColor ?? '#e9e4d8') }, lRib: four(RIB[c.rib?.[0] ?? 'none'], c.rib?.[1] ?? .004, c.rib?.[2] ?? .3, c.rib?.[3] ?? 0),
    lCell: four(c.cell?.[0] ?? 0, c.cell?.[1] ?? 1, c.cell?.[2] ?? 0, c.round ? 1 : 0), lLed: four(...led), lBulb: four(c.bulb?.[0] ?? 0, c.bulb?.[1] ?? 0, c.bulb?.[2] ?? .55, c.cap ? 1 : 0), lBase: four(c.depth ?? .02, c.bright ?? .8, c.curve ?? .6, KIND[c.kind ?? 'bowl']), lCell2: four(c.milk ?? .05, c.rough ?? .06, c.glow ?? 1, c.cell?.[3] ?? 1) };
  const base = m.onBeforeCompile, key = m.customProgramCacheKey?.() ?? ''; Object.assign(m, { transparent: false, depthWrite: true, opacity: 1 });
  m.onBeforeCompile = (s, r) => {
    base?.call(m, s, r); Object.assign(s.uniforms, u); s.vertexShader = 'attribute vec2 lq, lh; attribute vec3 lu, lv; varying vec2 vLq, vLh; varying vec3 vLu, vLv;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLq = lq; vLh = lh; vLu = normalMatrix * lu; vLv = normalMatrix * lv;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', LIB + '\nuniform vec4 lCell2;\nvoid main() {').replace('#include <lights_physical_fragment>', BODY);
  };
  m.customProgramCacheKey = () => key + '-lens'; m.needsUpdate = true;
}

// 読み込んだバイクに1回。spec = { 材質の名前: 値 }。paint だけの行は、形で作った反射板の色と粗さを変える。follow: 明るさを合わせる相手の材質
export function fitLenses(bike, spec) {
  if (!spec) return bike; bike.object.updateMatrixWorld(true); const M = bike.materials, done = Object.entries(spec).filter(([k]) => M[k]); for (const [k, c] of done) if (c.paint) { const [col, metal, rough] = c.paint; M[k].color.set(col); M[k].metalness = metal; M[k].roughness = rough; } else dress(M[k], c);
  bike.object.traverse((o) => { if (o.isMesh) for (const [k, c] of done) if (o.material === M[k] && !c.paint) { frames(o, c.split); if (c.shadow === false) o.castShadow = false; } });
  // にじむ光の板は、レンズの面に切られないよう 7cm だけ手前に出す
  const near = (s) => { s.vertexShader = s.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', 'mvPosition.xyz *= max(.2, 1. - .07 / length(mvPosition.xyz)); gl_Position = projectionMatrix * mvPosition;'); };
  bike.object.traverse((o) => { if (o.isSprite) { o.material.onBeforeCompile = near; o.material.customProgramCacheKey = () => 'near-glow'; o.material.needsUpdate = true; } });
  const follow = done.filter(([, c]) => c.follow && M[c.follow]); if (follow.length) { const glow = bike.glow; bike.glow = function (on) { glow.call(this, on); for (const [k, c] of follow) { M[k].emissive.copy(M[c.follow].emissive); M[k].emissiveIntensity = M[c.follow].emissiveIntensity; } }; bike.glow(false); } return bike;
}
