// 背景の共通部分: 乱数と模様、道の線、空と光、木。island.js(架空の島)・tsunoshima.js(角島大橋)・nishiizu.js(西伊豆スカイライン)が使う
import * as THREE from 'three';
import { SPECIES, foliageCards, foliagePixels, barkPixels, woodMesh } from './trees.js';

export const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
export const fbm = (x, z) => noise(x, z) * .55 + noise(x * 2.1 + 7, z * 2.1 + 3) * .29 + noise(x * 4.3 + 1, z * 4.3 + 9) * .16;

// 点列をなめらかにつなぎ、1m ごとの位置・向き・曲がりの強さにする
export function lineOf(pts, closed = true) {
  const curve = new THREE.CatmullRomCurve3(pts, closed, closed === true ? undefined : 'centripetal'); curve.arcLengthDivisions = Math.max(4000, pts.length * 12); const length = curve.getLength(), n = Math.round(length), P = curve.getSpacedPoints(n).slice(0, n), step = length / n;
  const J = (i) => closed ? (i + n) % n : clamp(i, 0, n - 1), T = P.map((_, i) => P[J(i + 2)].clone().sub(P[J(i - 2)]).normalize()), yaw = T.map((t) => Math.atan2(t.x, t.z));
  const K = yaw.map((_, i) => { const d = yaw[J(i + 5)] - yaw[J(i - 5)]; return Math.atan2(Math.sin(d), Math.cos(d)) / (10 * step); });     // 左へ曲がると +
  const at = (s, o = {}) => { const f = closed ? ((s / step) % n + n) % n : clamp(s / step, 0, n - 1), i = Math.floor(f), j = J(i + 1), w = f - i; o.x = mix(P[i].x, P[j].x, w); o.y = mix(P[i].y, P[j].y, w); o.z = mix(P[i].z, P[j].z, w); let tx = mix(T[i].x, T[j].x, w), tz = mix(T[i].z, T[j].z, w); const l = Math.hypot(tx, tz); o.tx = tx / l; o.tz = tz / l; o.grade = mix(T[i].y, T[j].y, w); o.k = mix(K[i], K[j], w); return o; };     // 左向きは (tz, -tx)
  const nearest = (x, z, from = 0, to = n, by = 1) => { let b = 1e12, bi = 0; for (let q = from; q < to; q += by) { const i = (q % n + n) % n, d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < b) { b = d; bi = q; } } return [bi, b]; };
  const side = (x, z, hint) => { let i; if (hint == null) { i = nearest(x, z, 0, n, 6)[0]; i = nearest(x, z, i - 6, i + 7)[0]; } else i = nearest(x, z, hint - 40, hint + 41)[0]; i = (i % n + n) % n; const p = P[i], l = Math.hypot(T[i].x, T[i].z), dx = x - p.x, dz = z - p.z, d = (dx * T[i].z - dz * T[i].x) / l; return { i, y: p.y, d: Math.sign(d || 1) * Math.max(Math.abs(d), Math.hypot(dx, dz) * .999) }; };
  return { length, n, step, P, at, side };
}

export function picture(w, h, draw, { repeat = true, srgb = true } = {}) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
// 絵(PNG)の画素をそのまま数値として読む
export async function pixels(url) { const b = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return { w: b.width, h: b.height, data: g.getImageData(0, 0, b.width, b.height).data }; }
export function dots(g, S, r, n, r0, r1, cols, flat = 1) { for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, a = r0 + r() * (r1 - r0), t = r() * 6.3; g.fillStyle = cols[Math.floor(r() * cols.length)]; for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { if (x + dx < -a || x + dx > S + a || y + dy < -a || y + dy > S + a) continue; g.beginPath(); g.ellipse(x + dx, y + dy, a, a * flat, t, 0, 6.3); g.fill(); } } }

// ---------- 道ばたの草: 進む先まで先に並べ、遠いほどまばらにする ----------
// buckets = 道に沿った 10m ごとの { x, z, m, c, n }。1株ごとに見える距離(far)が違い、近づくと1株ずつ伸びてくるので、まとめて急に現れない
export const TUFT_GROW = `float grow = smoothstep(far, far * .72, fd); transformed *= grow; transformed.xz *= 1. + .9 * smoothstep(reachT * .25, reachT, fd);`;
export function createTufts({ mesh, buckets, reach }) {
  const cap = mesh.instanceMatrix.count, far = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage), dir = new THREE.Vector3(), lastAt = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3(); mesh.geometry.setAttribute('far', far); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); let was = 0;
  return (cam) => {
    const R = reach.value, near = R * .20; cam.getWorldDirection(dir); if (R === was && lastAt.distanceToSquared(cam.position) < 4 && lastDir.dot(dir) > .985) return; was = R; lastAt.copy(cam.position); lastDir.copy(dir);
    const L = []; for (const b of buckets) { const dx = b.x - cam.position.x, dz = b.z - cam.position.z, d = Math.hypot(dx, dz) - 11; if (d > R || (d > 6 && dx * dir.x + dz * dir.z < -.25 * (d + 11))) continue; L.push([d, b]); } L.sort((a, b) => a[0] - b[0]);
    let n = 0; for (const [d, b] of L) { const k = Math.min(cap - n, Math.ceil(b.n * (d <= near ? 1 : 1 - Math.sqrt((d - near) / (R - near))))); if (k <= 0) continue; mesh.instanceMatrix.array.set(b.m.subarray(0, k * 16), n * 16); mesh.instanceColor.array.set(b.c.subarray(0, k * 3), n * 3); for (let i = 0; i < k; i++) far.array[n + i] = near + (R - near) * (1 - i / b.n) ** 2; n += k; }
    mesh.count = n; for (const a of [mesh.instanceMatrix, mesh.instanceColor, far]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  };
}

// ---------- 木(近い・中くらい・遠い の3段の細かさ) ----------
export function createForest({ parent: g, keep, bin, cfg, grow }) {      // grow: T.ez のある木を、別の作り方(eztrees.js)で作る
  const std = (o) => keep(new THREE.MeshStandardMaterial(o)), tint = new THREE.Color();
  const texOf = (px, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0); const t = keep(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; return t; };
  const leafTex = { broad: texOf(foliagePixels('broad'), 256, 256), needle: texOf(foliagePixels('needle'), 256, 256) }, leafMat = {}, wind = { value: 0 }, sunView = { value: new THREE.Vector3() }, sunCol = { value: new THREE.Color() }; for (const k of ['broad', 'needle']) {
    const m = leafMat[k] = std({ map: leafTex[k], alphaTest: .4, side: THREE.DoubleSide, vertexColors: true, roughness: .8 });
    m.onBeforeCompile = (q) => {      // 葉の裏も暗くしない。逆光では透けて明るく、風で枝先が少し揺れる
      q.uniforms.wind = wind; q.uniforms.sunView = sunView; q.uniforms.sunCol = sunCol;
      q.vertexShader = 'uniform float wind;\n' + q.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3].x * .31 + instanceMatrix[3].z * .17, bend = max(position.y - .25, 0.) + length(position.xz) * .5;
        transformed.x += (.5 * sin(wind + ph) + .3 * sin(wind * 2. + ph * 1.7) + .2 * sin(wind * 5. + ph * 3.1 + position.x * 11.)) * .022 * bend; transformed.z += .5 * cos(wind * .9 + ph) * .016 * bend;`);
      q.fragmentShader = 'uniform vec3 sunView, sunCol;\n' + q.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = gl_FrontFacing ? 1. : -1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * sunCol * (pow(max(dot(-normalize(vViewPosition), sunView), 0.), 3.) * .6 + .10);\n#include <opaque_fragment>');
    }; m.customProgramCacheKey = () => 'island-leaf';
  }
  const attr = (o) => { const q = keep(new THREE.BufferGeometry()); for (const [k, n, s] of [['pos', 'position', 3], ['nrm', 'normal', 3], ['uv', 'uv', 2], ['col', 'color', 3]]) q.setAttribute(n, new THREE.BufferAttribute(o[k] instanceof Float32Array ? o[k] : new Float32Array(o[k]), s)); if (o.idx) q.setIndex(o.idx); return q; };
  const groups = cfg.trees.map((T) => { if (T.ez) { const q = grow(T); return { T, list: [], shape: q, lods: q.lods.map((l) => ({ leaf: attr(l.leaf), wood: attr(l.wood) })), bark: std({ color: T.bark, vertexColors: true, roughness: .95 }) }; } const shape = SPECIES[T.name](T.seed), bark = std({ map: texOf(barkPixels(shape.bark), 64, 256), color: T.bark, vertexColors: true, roughness: .95 }), D = cfg.leafDensity * (T.dense ?? 1); return { T, list: [], lods: [[1, 1, false], [.32, 1.55, true], [.09, 2.6, null]].map(([k, size, lite]) => ({ leaf: attr(foliageCards(shape, T.seed, D * k, size)), wood: lite === null ? (cfg.farTrunk ? attr(woodMesh({ limbs: [shape.limbs[0]] }, true)) : null) : attr(woodMesh(lite && cfg.farTrunk ? { limbs: shape.limbs.filter((l) => l.depth > 1 || l.kind === 'trunk') } : shape, lite)) })), bark, shape }; });
  function finish() {
    for (const G of groups) { G.sets = G.lods.map((q) => { const mk = (geo, mat) => { if (!geo) return null; const m = new THREE.InstancedMesh(geo, mat, Math.max(1, G.list.length)); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; g.add(m); bin.push(m); return m; }; const leaf = mk(q.leaf, leafMat[G.shape.foliage]); leaf.setColorAt(0, tint); return { leaf, wood: mk(q.wood, G.bark) }; }); }
  }
  let detail = cfg.lod.high; const eyeDir = new THREE.Vector3();
  function sortTrees(cam) { cam.getWorldDirection(eyeDir); for (const G of groups) { const n = [0, 0, 0]; for (const o of G.list) { const dx = o.x - cam.position.x, dz = o.z - cam.position.z, d = Math.hypot(dx, dz); if (d > (G.T.reach ?? cfg.treeFar ?? 1e9)) continue; if (d > 14 && (dx * eyeDir.x + dz * eyeDir.z) < -.05 * d) continue; const k = d < detail[0] ? 0 : d < detail[1] || o.shore ? 1 : 2, S = G.sets[k]; S.leaf.setMatrixAt(n[k], o.m); S.leaf.setColorAt(n[k], o.c); S.wood?.setMatrixAt(n[k], o.m); n[k]++; } G.sets.forEach((S, k) => { for (const m of [S.leaf, S.wood]) if (m) { m.count = n[k]; m.visible = n[k] > 0; for (const q of [m.instanceMatrix, m.instanceColor]) if (q) { q.clearUpdateRanges(); q.addUpdateRange(0, n[k] * q.itemSize); q.needsUpdate = true; } } }); } }

  return { groups, wind, sunView, sunCol, finish, sort: sortTrees, setDetail(k) { detail = cfg.lod[k]; } };
}

// ---------- 空と光 ----------
export function createSky({ renderer, scene, parent: g, keep, cfg }) {
  const skyMat = keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, low: { value: new THREE.Color() }, cl: { value: new THREE.Color() }, disc: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, stars: { value: 0 }, size: { value: .9998 }, glow: { value: 0 }, plain: { value: 0 }, heap: { value: cfg.heap ?? 1 }, thin: { value: cfg.cloud ?? .82 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 a, b, low, cl, disc, sun; uniform float stars, size, glow, plain, heap, thin; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.2))) * 43758.5); }
      // 雲: 格子ごとに向きの違う傾きをつなぐ模様を、回しながら重ねる(縦横のマス目が見えないように)
      vec2 h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); float t = fract((q.x + q.y) * q.z) * 6.2832; return vec2(cos(t), sin(t)); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p), w = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(dot(h2(i), f), dot(h2(i+vec2(1,0)), f-vec2(1,0)), w.x), mix(dot(h2(i+vec2(0,1)), f-vec2(0,1)), dot(h2(i+vec2(1,1)), f-vec2(1,1)), w.x), w.y); }
      const mat2 turn = mat2(.80, .60, -.60, .80);
      float body(vec2 p){ p += .55 * vec2(n(p * .7 + 3.1), n(p * .7 + 17.7)); vec2 r = turn * p * 2.6; p += .20 * vec2(n(r + 7.7), n(r + 31.3)); float s = n(p); p = turn * p * 2.03 + 5.2; s += .5 * n(p); p = turn * p * 2.07 + 1.7; return s + .27 * n(p); }
      float edge(vec2 p){ p = turn * p * 7.3; float s = n(p); p = turn * p * 2.1 + 9.1; s += .5 * n(p); p = turn * p * 2.2 + 2.3; return s + .26 * n(p); }
      vec2 pile_(vec2 q, float y){ float s = body(q * vec2(.55, .8)) + .30 * edge(q * .55), top = .60 * n(vec2(q.x * .33, 3.7)) + .42 * n(vec2(q.x * .9, 8.1)); float a = smoothstep(.0, .10, s * .55 + top + .02 - y * 5.5) * smoothstep(-.002, .016, y + .010 * n(vec2(q.x * 1.7, 1.))); return vec2(a, smoothstep(-.35, .45, s * .9 + y * 5. - .15)); }
      void main(){ vec3 v = normalize(d); float y = v.y, m = dot(v, sun); vec3 c = mix(b, a, pow(clamp(y, 0., 1.), .5)); c += disc * glow * (pow(max(m, 0.), 8.) * .35 + pow(max(m, 0.), 90.) * .5);
        vec2 p = v.xz / max(y + .13, .06) * 1.05, toSun = normalize(sun.xz + vec2(1e-4)) * .16; float cover = 0., lee = 0.; if (y > .015) { float q = body(p); if (q > -.30) { float fine = edge(p); cover = smoothstep(.0, .36, q - .09 + .27 * fine) * smoothstep(.015, .16, y); if (cover > 0.) lee = clamp((body(p + toSun) - q) * 1.9 + .12 + max(q, 0.) * .8 - fine * .35, 0., 1.); } }
        if (stars > 0.) { vec3 k = v * 150., id = floor(k); float s = h(id.xy + id.z * 17.3); vec3 o = fract(k) - .5; c += stars * step(.985, s) * smoothstep(.3, 0., length(o)) * (.25 + 1.6 * pow(fract(s * 91.7), 4.)) * smoothstep(.02, .25, y) * (1. - cover); }
        c += disc * smoothstep(size, size + .00006, m) * (1. - plain) * (1. - cover * .8) * 4.; vec3 puff = mix(cl * 1.05, mix(cl, a, .42) * .84, lee * smoothstep(.2, 1., cover)) + disc * glow * pow(max(m, 0.), 6.) * .4; c = mix(c, puff, cover * thin);
        // 水平線の入道雲。継ぎ目が出ないよう、前半分と後ろ半分を別に作って重ねる
        float half_ = smoothstep(-.12, .12, v.x); if (heap > 0. && y < .3 && plain < .5) { vec2 r1 = pile_(vec2(atan(v.z, v.x) * 7., y * 26.), y), r2 = pile_(vec2(atan(-v.z, -v.x) * 7. + 41., y * 26.), y), k = mix(r2, r1, half_); c = mix(c, mix(b, cl * 1.06, k.y), k.x * .85); }
        c = mix(c, low, smoothstep(0., -.03, y) * plain); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })), dome = new THREE.Mesh(keep(new THREE.SphereGeometry(2200, 32, 20)), skyMat); g.add(dome); dome.renderOrder = -1; dome.frustumCulled = false;
  scene.fog = new THREE.Fog('#fff', 120, 1500); const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.bias = -.0003; sun.shadow.normalBias = .010; { const c = sun.shadow.camera; c.left = c.bottom = -4.2; c.right = c.top = 4.2; c.near = 1; c.far = 60; } g.add(sun, sun.target); const sunFrom = new THREE.Vector3(), envs = {}; let now = null;
  function set(id) {
    const t = now = cfg.times[id], u = skyMat.uniforms; sunFrom.set(...t.sun.from).normalize(); u.a.value.set(t.sky.top); u.b.value.set(t.sky.horizon); u.low.value.set(t.sky.ground); u.cl.value.set(t.sky.cloud); u.disc.value.set(t.sky.disc); u.sun.value.copy(sunFrom); u.size.value = t.sky.size; u.glow.value = t.sky.glow;
    if (!envs[id]) { u.stars.value = 0; u.plain.value = 1; const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), m = new THREE.Mesh(keep(new THREE.SphereGeometry(50, 32, 20)), skyMat); es.add(m); envs[id] = keep(pm.fromScene(es, .01, 1, 100)); pm.dispose(); u.plain.value = 0; }
    u.stars.value = t.stars; scene.environment = envs[id].texture; scene.environmentIntensity = t.environment; renderer.toneMappingExposure = t.exposure; scene.fog.color.set(t.fog); sun.color.set(t.sun.color); sun.intensity = t.sun.intensity;
    return t;
  }
  // 海の色を、いまの空と日に合わせる
  function tintSea(w, t) { const u = skyMat.uniforms; for (const k of ['deep', 'mid', 'shallow', 'sand', 'reef']) if (w[k] && t.sea[k]) w[k].value.set(t.sea[k]); w.haze.value = t.sea.haze; w.light.value = t.sea.light; w.skyA.value.copy(u.a.value); w.skyB.value.copy(u.b.value); w.sunC.value.set(t.sky.disc).multiplyScalar(t.sea.glitter); w.sunD.value.copy(sunFrom); w.fogC.value.set(t.fog); }
  return { sun, sunFrom, dome, set, tintSea, get now() { return now; }, get environment() { return envs[Object.keys(cfg.times).find((k) => cfg.times[k] === now)].texture; } };
}
