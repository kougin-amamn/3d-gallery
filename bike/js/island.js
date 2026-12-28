// 島の一周道路: 海沿いの2車線、ガードレール、電柱と街路灯、山の斜面と木、海、空。形も絵もコードで作る。
// 道は時計回り。左側通行なので、バイクの左が海、右が山になる。
import * as THREE from 'three';
import { SPECIES, foliageCards, foliagePixels, barkPixels, woodMesh } from './trees.js';

const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
const fbm = (x, z) => noise(x, z) * .55 + noise(x * 2.1 + 7, z * 2.1 + 3) * .29 + noise(x * 4.3 + 1, z * 4.3 + 9) * .16;

// ---------- 道の中心線。1m ごとの位置・向き・曲がりの強さ ----------
export function makeRoute(R) {
  const pts = []; for (let i = 0; i < 180; i++) { const a = i / 180 * Math.PI * 2; let r = R.radius, y = R.height; for (const [n, k, p] of R.bends) r += k * Math.sin(n * a + p); for (const [n, k, p] of R.slopes) y += k * Math.sin(n * a + p); pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  const curve = new THREE.CatmullRomCurve3(pts, true); curve.arcLengthDivisions = 4000; const length = curve.getLength(), n = Math.round(length), P = curve.getSpacedPoints(n).slice(0, n), step = length / n;
  const T = P.map((_, i) => P[(i + 2) % n].clone().sub(P[(i + n - 2) % n]).normalize()), yaw = T.map((t) => Math.atan2(t.x, t.z));
  const K = yaw.map((_, i) => { const d = yaw[(i + 5) % n] - yaw[(i + n - 5) % n]; return Math.atan2(Math.sin(d), Math.cos(d)) / (10 * step); });     // 左へ曲がると +
  const at = (s, o = {}) => { const f = ((s / step) % n + n) % n, i = Math.floor(f), j = (i + 1) % n, w = f - i; o.x = mix(P[i].x, P[j].x, w); o.y = mix(P[i].y, P[j].y, w); o.z = mix(P[i].z, P[j].z, w); let tx = mix(T[i].x, T[j].x, w), tz = mix(T[i].z, T[j].z, w); const l = Math.hypot(tx, tz); o.tx = tx / l; o.tz = tz / l; o.grade = mix(T[i].y, T[j].y, w); o.k = mix(K[i], K[j], w); return o; };     // 左向きは (tz, -tx)
  const nearest = (x, z, from = 0, to = n, by = 1) => { let b = 1e12, bi = 0; for (let q = from; q < to; q += by) { const i = (q % n + n) % n, d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < b) { b = d; bi = q; } } return [bi, b]; };
  const side = (x, z, hint) => { let i; if (hint == null) { i = nearest(x, z, 0, n, 6)[0]; i = nearest(x, z, i - 6, i + 7)[0]; } else i = nearest(x, z, hint - 40, hint + 41)[0]; i = (i % n + n) % n; const p = P[i], l = Math.hypot(T[i].x, T[i].z), dx = x - p.x, dz = z - p.z, d = (dx * T[i].z - dz * T[i].x) / l; return { i, y: p.y, d: Math.sign(d || 1) * Math.max(Math.abs(d), Math.hypot(dx, dz) * .999) }; };
  return { length, n, step, P, at, side };
}

// 地面の高さ: d は道の中心からの横の距離(海側が +)
function landAt(x, z, d, y) {
  const n1 = fbm(x * .013 + 3, z * .013), n3 = fbm(x * .11, z * .11);
  if (d > 0) { const u = d - 5, w = 13 + 34 * n1 * n1 * 1.6, t = clamp(u / w); if (u <= 0) return y - .06 * clamp((d - 3.7) / .4); const e = smooth(t); return mix(y - .06 - .16 * Math.min(u, 3), -4, e) + (n3 - .5) * 3.4 * smooth(u / 4) * (1 - t * .5); }
  const u = -d - 5.3; if (u <= 0) return y; return y + 1.5 * smooth(u / 2.6) + 40 * (1 - Math.exp(-((Math.max(0, u - 2.5) / 62) ** 1.35))) * (.55 + .9 * fbm(x * .017 + 11, z * .017 + 5)) + (n3 - .5) * 3 * smooth(u / 9);
}

function picture(w, h, draw, { repeat = true, srgb = true } = {}) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function dots(g, S, r, n, r0, r1, cols, flat = 1) { for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, a = r0 + r() * (r1 - r0), t = r() * 6.3; g.fillStyle = cols[Math.floor(r() * cols.length)]; for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { if (x + dx < -a || x + dx > S + a || y + dy < -a || y + dy > S + a) continue; g.beginPath(); g.ellipse(x + dx, y + dy, a, a * flat, t, 0, 6.3); g.fill(); } } }

export function buildIsland({ renderer, scene, route, cfg }) {
  const bin = [], keep = (o) => (bin.push(o), o), g = new THREE.Group(); g.name = 'island'; scene.add(g);
  const std = (o) => keep(new THREE.MeshStandardMaterial(o)), tmp = {}, put = (geo, mat, o = {}) => { const m = new THREE.Mesh(keep(geo), mat); m.receiveShadow = true; Object.assign(m, o); g.add(m); return m; };
  // 断面 [[横, 高さ]...] を道に沿って伸ばす。横の + は海側
  function sweep(prof, { from = 0, to = route.length, step = 2, vScale = 1, uScale = 1, color, land = false, flip = false } = {}) {
    const n = Math.max(1, Math.round((to - from) / step)), m = prof.length, pos = [], uv = [], col = [], idx = [];
    for (let i = 0; i <= n; i++) { const s = from + (to - from) * i / n, f = route.at(s, tmp); for (const [d, h] of prof) { const x = f.x + f.tz * d, z = f.z - f.tx * d, y = land ? landAt(x, z, d, f.y) + (h || 0) : f.y + h; pos.push(x, y, z); uv.push(d * uScale, s * vScale); if (color) col.push(...color(x, y, z, d)); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m, e = c + 1; flip ? idx.push(a, b, c, b, e, c) : idx.push(a, c, b, b, c, e); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (color) q.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); q.setIndex(idx); q.computeVertexNormals(); return q;
  }
  const L = cfg.road, E = L.lane + .15;

  // ---- 路面と線 ----
  const tar = keep(picture(1024, 1024, (c, S) => { const r = rng(11); c.fillStyle = '#56585a'; c.fillRect(0, 0, S, S); dots(c, S, r, 80, 40, 130, ['rgba(60,61,63,.10)', 'rgba(118,117,113,.08)']); dots(c, S, r, 26000, .6, 2, ['rgba(34,35,37,.5)', 'rgba(150,148,142,.42)', 'rgba(96,97,98,.5)', 'rgba(186,182,174,.2)'], .8); c.strokeStyle = 'rgba(30,31,33,.5)'; c.lineWidth = 2; for (let i = 0; i < 3; i++) { let x = r() * S, y = r() * S; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 16; k++) { x += (r() - .5) * 46; y += 12 + r() * 14; c.lineTo(x, y); } c.stroke(); } }));
  const tarMat = std({ map: tar, bumpMap: tar, bumpScale: .7, roughness: .86, envMapIntensity: .55 }); put(sweep([[-E - .45, -.02], [-E, 0], [0, .03], [E, 0], [E + .45, -.02]], { uScale: .4, vScale: .4 }), tarMat, { name: 'road' });
  const lineMat = (color) => std({ color, roughness: .62, envMapIntensity: .6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), white = lineMat('#dad9d2'), yellow = lineMat('#e3a51e'), crown = (d) => .03 * (1 - Math.abs(d) / E) + .006, strip = (d, w, o) => sweep([[d - w / 2, crown(d)], [d + w / 2, crown(d)]], o);
  for (const d of [-L.lane, L.lane]) put(strip(d, .15), white);
  const merge = (list) => { const pos = [], uv = [], nor = [], idx = []; for (const q of list) { const b = pos.length / 3; pos.push(...q.attributes.position.array); uv.push(...q.attributes.uv.array); nor.push(...q.attributes.normal.array); for (const i of q.index.array) idx.push(b + i); q.dispose(); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return o; };
  const dash = [], solid = []; for (let s = 0; s + 10 <= route.length; s += 10) { const tight = Math.abs(route.at(s + 5, tmp).k) > 1 / L.noPassing; tight ? solid.push(strip(0, .15, { from: s, to: s + 10 })) : dash.push(strip(0, .15, { from: s + 2, to: s + 7 })); } if (dash.length) put(merge(dash), white); if (solid.length) put(merge(solid), yellow);      // きつい曲がりは黄色の実線

  // ---- 山側の側溝と縁石、海側のガードレール ----
  const concrete = std({ color: '#a9a89f', roughness: .92, envMapIntensity: .6 }); put(sweep([[-5.35, .20], [-5.22, .20], [-5.20, -.02], [-4.72, -.06], [-4.18, -.02], [-E - .40, -.012]]), concrete);
  const steel = std({ color: '#d3d6d5', roughness: .42, metalness: .55, side: THREE.DoubleSide }), RAIL = E + 1.0, rail = [[0, .44], [-.05, .49], [-.05, .53], [-.005, .575], [-.005, .605], [-.05, .65], [-.05, .69], [0, .74]].map(([d, h]) => [RAIL + d, h]); put(sweep(rail), steel, { castShadow: true });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), spot = (s, d, h = 0) => { const f = route.at(s, tmp); return M.compose(v.set(f.x + f.tz * d, f.y + h, f.z - f.tx * d), Q.setFromAxisAngle(UP, Math.atan2(f.tx, f.tz)), one); };
  const many = (geo, mat, list, shadow = true) => { const m = new THREE.InstancedMesh(keep(geo), mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; g.add(m); bin.push(m); return m; }, every = (gap, fn) => { const n = Math.round(route.length / gap), o = []; for (let i = 0; i < n; i++) { const x = fn(i * route.length / n, i); if (x) o.push(x.clone()); } return o; };
  many(new THREE.CylinderGeometry(.057, .057, 1.5, 12).translate(0, .02, 0), steel, every(4, (s) => spot(s, RAIL + .075)));
  const eye = std({ color: '#ffb04a', emissive: '#ff8f1c', emissiveIntensity: .2, roughness: .25 }); many(new THREE.CylinderGeometry(.042, .042, .014, 18).rotateX(Math.PI / 2), eye, every(12, (s) => spot(s, RAIL + .06, .84)), false);

  // ---- 曲がりの矢印板 ----
  const arrow = keep(picture(256, 256, (c, S) => { c.fillStyle = '#f4b81c'; c.fillRect(0, 0, S, S); c.fillStyle = '#16171a'; c.beginPath(); c.moveTo(60, 28); c.lineTo(124, 28); c.lineTo(204, 128); c.lineTo(124, 228); c.lineTo(60, 228); c.lineTo(140, 128); c.fill(); }, { repeat: false })), board = std({ map: arrow, roughness: .5, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: arrow, emissiveIntensity: 0 });
  const signs = { 1: [], [-1]: [] }, legs = []; every(14, (s) => { const k = route.at(s, tmp).k; if (Math.abs(k) < 1 / L.chevron) return null; const right = k < 0, d = right ? RAIL + .35 : -5.7; legs.push(spot(s, d).clone()); signs[right ? -1 : 1].push(spot(s, d, 1.42).clone()); return null; });
  // 走ってくる側(後ろ)から見る板。右曲がりは矢印が右を向く
  const face = (m) => { const q = new THREE.PlaneGeometry(.62, .62).rotateY(Math.PI); if (m) { const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); } return q; }; if (signs[-1].length) many(face(false), board, signs[-1]); if (signs[1].length) many(face(true), board, signs[1]); if (legs.length) many(new THREE.CylinderGeometry(.03, .03, 1.9, 10).translate(0, .85, .03), steel, legs);

  // ---- 電柱・電線・街路灯(山側) ----
  const pole = std({ color: '#8d8c86', roughness: .9 }), dark = std({ color: '#3a3d40', roughness: .6, metalness: .4 }), PD = -6.1, gap = route.length / Math.round(route.length / L.poles), nPole = Math.round(route.length / gap), PH = 8.6;
  many(new THREE.CylinderGeometry(.11, .165, 10, 14).translate(0, 4, 0), pole, every(gap, (s) => spot(s, PD))); many(new THREE.BoxGeometry(1.5, .09, .09), dark, every(gap, (s) => spot(s, PD, PH)));
  const wires = [], wp = (i, d) => { const f = route.at(i * gap, {}); return new THREE.Vector3(f.x + f.tz * (PD + d), f.y + PH + .1, f.z - f.tx * (PD + d)); }; for (const [d, h] of [[-.65, 0], [0, 0], [.65, 0], [.1, -1.5]]) for (let i = 0; i < nPole; i++) { const a = wp(i, d), b = wp(i + 1, d); let prev = null; for (let t = 0; t <= 14; t++) { const u = t / 14, q = a.clone().lerp(b, u); q.y += h - 4 * .75 * u * (1 - u); if (prev) wires.push(prev, q); prev = q; } }
  const wm = keep(new THREE.LineBasicMaterial({ color: '#26282a' })); g.add(new THREE.LineSegments(keep(new THREE.BufferGeometry().setFromPoints(wires)), wm));
  const lampS = []; for (let i = 0; i < nPole; i += 2) lampS.push(i * gap); const lampMat = std({ color: '#e9ecec', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: .4 }), LH = 6.3; many(new THREE.CylinderGeometry(.032, .032, 2.1, 8).rotateZ(Math.PI / 2).translate(1.05, 0, 0), dark, lampS.map((s) => spot(s, PD, LH).clone())); many(new THREE.BoxGeometry(.62, .09, .24).translate(2.2, 0, 0), dark, lampS.map((s) => spot(s, PD, LH + .03).clone())); many(new THREE.BoxGeometry(.54, .03, .19).translate(2.2, -.05, 0), lampMat, lampS.map((s) => spot(s, PD, LH + .03).clone()), false);
  const pool = keep(picture(128, 128, (c, S) => { const q = c.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, .55], [.35, .32], [.7, .08], [1, 0]].forEach(([s, a]) => q.addColorStop(s, `rgba(255,255,255,${a})`)); c.fillStyle = q; c.fillRect(0, 0, S, S); }, { repeat: false })), poolMat = keep(new THREE.MeshBasicMaterial({ map: pool, color: '#ffb96a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, opacity: 0 }));
  const pools = lampS.map((s) => { const q = sweep([[-5.2, .02], [-2.5, .04], [0, .05], [2.5, .04], [4.4, .02]], { from: s - 8, to: s + 8 }), u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, clamp((u.getX(i) + 7.6) / 12.8), clamp((u.getY(i) - s + 8) / 16)); return q; }), poolMesh = put(merge(pools), poolMat); poolMesh.renderOrder = 1; poolMesh.receiveShadow = false;
  const near = new THREE.PointLight('#ffc98c', 0, 26, 1.6); g.add(near);     // いちばん近い街路灯だけ、本物の光にする

  // ---- 地面 ----
  const c1 = new THREE.Color(), pal = Object.fromEntries(Object.entries(cfg.land).map(([k, q]) => [k, new THREE.Color(q)]));
  const paintLand = (x, y, z, d, steep = 0) => { const n = fbm(x * .06, z * .06), m = fbm(x * .4, z * .4); c1.copy(pal.grass).lerp(pal.dry, clamp((n - .42) * 2.6)).lerp(pal.deep, clamp((m - .55) * 2)); const rock = d > 0 ? clamp((d - 7) / 5) * clamp(1.25 - n) : clamp((steep - .62) * 4); c1.lerp(pal.rock, clamp(rock)); if (y < 1.7) c1.lerp(pal.sand, clamp((1.7 - y) / 1)); if (y < .35) c1.multiplyScalar(.68); c1.multiplyScalar(.82 + .36 * m); return [c1.r, c1.g, c1.b]; };
  const grain = keep(picture(512, 512, (c, S) => { const r = rng(7); c.fillStyle = '#c9c9c9'; c.fillRect(0, 0, S, S); dots(c, S, r, 240, 12, 54, ['rgba(150,150,150,.14)', 'rgba(240,240,240,.14)']); dots(c, S, r, 9000, .6, 2.4, ['rgba(110,110,110,.5)', 'rgba(250,250,250,.45)', 'rgba(170,170,170,.5)'], .4); }));
  const soil = std({ map: grain, bumpMap: grain, bumpScale: 1.4, vertexColors: true, roughness: 1, envMapIntensity: .55 }), out = [E + .28, E + .5, 4.5, 5.2, 6.2, 7.5, 9, 11, 13.5, 16], inn = [-16, -13, -10.5, -8.5, -7.2, -6.3, -5.7, -5.33];
  for (const pr of [out, inn]) put(sweep(pr.map((d) => [d, d === out[0] ? -.07 : 0]), { land: true, uScale: .22, vScale: .22, color: (x, y, z, d) => paintLand(x, y, z, d) }), soil);
  const HALF = cfg.size / 2, N = cfg.cells, pos = [], col = [], uv = [], idx = [], H = new Float32Array((N + 1) ** 2), shore = new Uint8Array((N + 1) ** 2);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = -HALF + cfg.size * i / N, z = -HALF + cfg.size * j / N, far = Math.hypot(x, z) > route.far, q = far ? { d: 200, y: 8 } : route.side(x, z), h = far ? -4 : landAt(x, z, q.d, q.y), a = Math.abs(q.d); H[j * (N + 1) + i] = h; shore[j * (N + 1) + i] = clamp((h + 4) / 8) * 255; pos.push(x, h - (a < 13.5 ? 2.2 * (1 - smooth((a - 9) / 4.5)) : 0), z); uv.push(x * .22, z * .22); col.push(q.d); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, e = c + 1; if (Math.max(H[a], H[b], H[c], H[e]) > -3.9) idx.push(a, c, b, b, c, e); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals(); { const nn = tg.attributes.normal, cc = []; for (let i = 0; i < col.length; i++) cc.push(...paintLand(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], col[i], 1 - nn.getY(i) + .35)); tg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); } put(tg, soil);
  const heightAt = (x, z, hint) => { const q = route.side(x, z, hint); return landAt(x, z, q.d, q.y); };

  // ---- 海 ----
  const shoreTex = keep(new THREE.DataTexture(shore, N + 1, N + 1, THREE.RedFormat)); shoreTex.magFilter = shoreTex.minFilter = THREE.LinearFilter; shoreTex.unpackAlignment = 1; shoreTex.needsUpdate = true;
  const seaMat = keep(new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, deep: { value: new THREE.Color() }, shallow: { value: new THREE.Color() }, skyA: { value: new THREE.Color() }, skyB: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(0, 1, 0) }, fogC: { value: new THREE.Color() }, light: { value: 1 }, shore: { value: shoreTex }, span: { value: HALF * 2 } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform float t, light, span; uniform vec3 deep, shallow, skyA, skyB, sunC, sunD, fogC; uniform sampler2D shore; varying vec3 w;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.2))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      vec2 wave(vec2 p, vec2 d, float k, float a, float s){ return d * a * cos(dot(p, d) * k + t * s); }
      void main(){ vec3 e = cameraPosition - w; float dist = length(e); e /= dist; vec2 p = w.xz; float fine = 1. / (1. + dist * .02);
        vec2 q = p + 9. * vec2(n(p * .03 + t * .04), n(p * .03 + 40. - t * .03)) + 2.5 * vec2(n(p * .13 - t * .06), n(p * .13 + 19.)); float far = 1. / (1. + dist * .006);
        vec2 g = wave(q, vec2(.8, .6), .17, .035, .8) + wave(q, vec2(-.45, .89), .29, .03, 1.1) + wave(q, vec2(.98, -.2), .61, .035, 1.6); g *= far;
        g += (vec2(n(q * .55 + t * .35), n(q * .55 + 31. - t * .3)) - .5) * .30 * (.35 + .65 * far) + (vec2(n(q * 1.7 + t * .7), n(q * 1.7 + 11. - t * .6)) - .5) * .34 * fine + (vec2(n(q * 5. - t), n(q * 5. + 17. + t * 1.2)) - .5) * .30 * fine * fine;
        vec3 N = normalize(vec3(-g.x, 1., -g.y)); float f = .03 + .97 * pow(1. - max(dot(N, e), 0.), 5.); vec3 r = reflect(-e, N); vec3 sky = mix(skyB, skyA, pow(clamp(r.y, 0., 1.), .5));
        vec2 uv = w.xz / span + .5; float land = (uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) ? texture2D(shore, uv).r * 8. - 4. : -4.; float sh = smoothstep(-3.9, -.2, land);
        vec3 c = mix(deep, shallow, sh * .85) * light * (.85 + .3 * n(p * .02)); c = mix(c, sky, min(f, .75)); c += sunC * (pow(max(dot(r, sunD), 0.), 260.) * 5. + pow(max(dot(r, sunD), 0.), 24.) * .10);
        float line = sin(land * 5.5 + t * .9 + n(p * .3) * 4.); float foam = smoothstep(-1.5, -.1, land) * smoothstep(.35, .95, line * .5 + .5 + n(p * 1.6 + t * .2) * .35 - .1); foam = max(foam, smoothstep(-.55, .05, land + (n(p * .9 + t * .3) - .5) * .5)); c = mix(c, vec3(.92, .95, .96) * light, foam * .8);
        c = mix(c, fogC, smoothstep(250., 1500., dist)); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  const sea = put(new THREE.CircleGeometry(1900, 64).rotateX(-Math.PI / 2), seaMat); sea.receiveShadow = false; sea.name = 'sea';
  const isl = keep(new THREE.MeshBasicMaterial({ fog: false })); for (const [a, r, w, h] of cfg.isles) { const pts = [new THREE.Vector2(-w, 0)]; for (let i = 1; i < 60; i++) { const u = i / 60, k = Math.sin(u * Math.PI) ** .8 * (.55 + .45 * fbm(u * 5 + a * 9, a)); pts.push(new THREE.Vector2(-w + 2 * w * u, h * k)); } pts.push(new THREE.Vector2(w, 0)); const m = put(new THREE.ShapeGeometry(new THREE.Shape(pts)), isl); m.position.set(Math.cos(a) * r, -1, Math.sin(a) * r); m.lookAt(0, -1, 0); m.receiveShadow = false; }

  // ---- 木(近い・中くらい・遠い の3段の細かさ) ----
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
  const r = rng(41), groups = cfg.trees.map((T) => { const shape = SPECIES[T.name](T.seed), bark = std({ map: texOf(barkPixels(shape.bark), 64, 256), color: T.bark, vertexColors: true, roughness: .95 }), D = cfg.leafDensity; return { T, list: [], lods: [[1, 1, false], [.32, 1.55, true], [.09, 2.6, null]].map(([k, size, lite]) => ({ leaf: attr(foliageCards(shape, T.seed, D * k, size)), wood: lite === null ? null : attr(woodMesh(shape, lite)) })), bark, shape }; });
  const tint = new THREE.Color(), addTree = (G, s, d) => { const f = route.at(s, tmp), x = f.x + f.tz * d, z = f.z - f.tx * d, q = route.side(x, z); if (Math.abs(q.d) < 7.6) return; const y = landAt(x, z, q.d, q.y); if (y < 2) return; const h = mix(...G.T.height, r()), m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - .15, z), new THREE.Quaternion().setFromAxisAngle(UP, r() * 6.28), new THREE.Vector3(h * (.9 + r() * .25), h, h * (.9 + r() * .25))); tint.set(G.T.leaf).offsetHSL((r() - .5) * .03, (r() - .5) * .08, (r() - .5) * .07); G.list.push({ m, x, z, c: tint.clone() }); };
  const pick = (sideKey) => { const W = groups.map((G) => G.T[sideKey]), sum = W.reduce((a, b) => a + b, 0); let t = r() * sum; for (let i = 0; i < W.length; i++) { t -= W[i]; if (t <= 0) return groups[i]; } return groups[0]; };
  for (let i = 0; i < cfg.treeCount.hill; i++) { const s = r() * route.length; if (fbm(s * .02, 5) < .34) continue; addTree(pick('hill'), s, -(8.2 + r() ** 1.5 * 95)); } for (let i = 0; i < cfg.treeCount.shore; i++) { const s = r() * route.length; if (fbm(s * .03, 9) > .5) addTree(pick('shore'), s, 8.4 + r() * 5); }
  for (const G of groups) { G.sets = G.lods.map((q) => { const mk = (geo, mat) => { if (!geo) return null; const m = new THREE.InstancedMesh(geo, mat, Math.max(1, G.list.length)); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; g.add(m); bin.push(m); return m; }; const leaf = mk(q.leaf, leafMat[G.shape.foliage]); leaf.setColorAt(0, tint); return { leaf, wood: mk(q.wood, G.bark) }; }); }
  let detail = cfg.lod.high; const eyeDir = new THREE.Vector3();
  function sortTrees(cam) { cam.getWorldDirection(eyeDir); for (const G of groups) { const n = [0, 0, 0]; for (const o of G.list) { const dx = o.x - cam.position.x, dz = o.z - cam.position.z, d = Math.hypot(dx, dz); if (d > 14 && (dx * eyeDir.x + dz * eyeDir.z) < -.05 * d) continue; const k = d < detail[0] ? 0 : d < detail[1] ? 1 : 2, S = G.sets[k]; S.leaf.setMatrixAt(n[k], o.m); S.leaf.setColorAt(n[k], o.c); S.wood?.setMatrixAt(n[k], o.m); n[k]++; } G.sets.forEach((S, k) => { for (const m of [S.leaf, S.wood]) if (m) { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }); } }

  // ---- 道ばたの草(バイクのまわりだけに置き、進んだ分だけ前へ送る) ----
  const bg = keep(new THREE.BufferGeometry()), bp = [], bn = []; for (let b = 0; b < 9; b++) { const a = b * 2.4, q = .03 + (b % 3) * .025, h = .16 + (b * 5 % 7) * .02, x = Math.cos(a) * q, z = Math.sin(a) * q, w = .009, c = Math.cos(a + 1.57) * w, s = Math.sin(a + 1.57) * w; bp.push(x - c, 0, z - s, x + c, 0, z + s, x * 3, h, z * 3); bn.push(0, 1, 0, 0, 1, 0, 0, 1, 0); } bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
  const NT = cfg.tufts, WIN = 84, tufts = new THREE.InstancedMesh(bg, std({ roughness: 1, side: THREE.DoubleSide, envMapIntensity: .6 }), NT), T0 = [], scl = new THREE.Vector3(), eul = new THREE.Euler(); tufts.frustumCulled = false; tufts.receiveShadow = true; g.add(tufts); bin.push(tufts);
  for (let i = 0; i < NT; i++) { const sea2 = r() < .55, a = .7 + r() * 1.1; T0.push({ o: r() * WIN, d: sea2 ? 4.0 + r() ** 1.5 * 5 : -(5.5 + r() ** 1.4 * 6), a, h: a * (.45 + r() * .8), y: r() * 6.28, at: null }); tufts.setColorAt(i, tint.setHSL(.18 + r() * .08, .32 + r() * .2, .13 + r() * .13)); }
  function setTufts(s) { let dirty = false; T0.forEach((q, i) => { const k = Math.round((s + 14 - q.o) / WIN), at = q.o + k * WIN; if (at === q.at) return; q.at = at; dirty = true; const f = route.at(at, tmp), x = f.x + f.tz * q.d, z = f.z - f.tx * q.d; tufts.setMatrixAt(i, M.compose(v.set(x, landAt(x, z, q.d, f.y) - .015, z), Q.setFromEuler(eul.set(0, q.y, 0)), scl.set(q.a, q.h, q.a))); }); if (dirty) tufts.instanceMatrix.needsUpdate = true; }

  // ---- 空と光 ----
  const skyMat = keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, low: { value: new THREE.Color() }, cl: { value: new THREE.Color() }, disc: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, stars: { value: 0 }, size: { value: .9998 }, glow: { value: 0 }, plain: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 a, b, low, cl, disc, sun; uniform float stars, size, glow, plain; varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.2))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 v = normalize(d); float y = v.y, m = dot(v, sun); vec3 c = mix(b, a, pow(clamp(y, 0., 1.), .5)); c += disc * glow * (pow(max(m, 0.), 8.) * .35 + pow(max(m, 0.), 90.) * .5);
        vec2 p = v.xz / max(y + .10, .05) * 1.1; float q = n(p) * .5 + n(p * 2.1 + 4.) * .27 + n(p * 4.3) * .15 + n(p * 8.7) * .08; float cover = smoothstep(.50, .76, q) * smoothstep(.02, .2, y);
        if (stars > 0.) { vec3 k = v * 150., id = floor(k); float s = h(id.xy + id.z * 17.3); vec3 o = fract(k) - .5; c += stars * step(.985, s) * smoothstep(.3, 0., length(o)) * (.25 + 1.6 * pow(fract(s * 91.7), 4.)) * smoothstep(.02, .25, y) * (1. - cover); }
        c += disc * smoothstep(size, size + .00006, m) * (1. - plain) * (1. - cover * .8) * 4.; c = mix(c, cl + disc * glow * pow(max(m, 0.), 6.) * .4, cover * .82); c = mix(c, low, smoothstep(0., -.03, y) * plain); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })), dome = put(new THREE.SphereGeometry(2200, 32, 20), skyMat); dome.receiveShadow = false; dome.renderOrder = -1; dome.frustumCulled = false;
  scene.fog = new THREE.Fog('#fff', 120, 1500); const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.bias = -.0003; sun.shadow.normalBias = .010; { const c = sun.shadow.camera; c.left = c.bottom = -4.2; c.right = c.top = 4.2; c.near = 1; c.far = 60; } g.add(sun, sun.target); const sunFrom = new THREE.Vector3(), envs = {}; let now = null;
  function setTime(id) {
    const t = now = cfg.times[id], u = skyMat.uniforms, w = seaMat.uniforms; sunFrom.set(...t.sun.from).normalize(); u.a.value.set(t.sky.top); u.b.value.set(t.sky.horizon); u.low.value.set(t.sky.ground); u.cl.value.set(t.sky.cloud); u.disc.value.set(t.sky.disc); u.sun.value.copy(sunFrom); u.size.value = t.sky.size; u.glow.value = t.sky.glow;
    if (!envs[id]) { u.stars.value = 0; u.plain.value = 1; const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), m = new THREE.Mesh(keep(new THREE.SphereGeometry(50, 32, 20)), skyMat); es.add(m); envs[id] = keep(pm.fromScene(es, .01, 1, 100)); pm.dispose(); u.plain.value = 0; }
    u.stars.value = t.stars; scene.environment = envs[id].texture; scene.environmentIntensity = t.environment; renderer.toneMappingExposure = t.exposure; scene.fog.color.set(t.fog); isl.color.set(t.isles); sun.color.set(t.sun.color); sun.intensity = t.sun.intensity;
    sunCol.value.set(t.sun.color).multiplyScalar(t.sun.intensity * .30); w.deep.value.set(t.sea.deep); w.shallow.value.set(t.sea.shallow); w.light.value = t.sea.light; w.skyA.value.copy(u.a.value); w.skyB.value.copy(u.b.value); w.sunC.value.set(t.sky.disc).multiplyScalar(t.sea.glitter); w.sunD.value.copy(sunFrom); w.fogC.value.set(t.fog);
    lampMat.emissiveIntensity = t.lamps * 7; poolMat.opacity = t.lamps * .5; poolMesh.visible = t.lamps > 0; eye.emissiveIntensity = .2 + t.lamps * .7; board.emissiveIntensity = t.lamps * .22;
  }
  let frame = 0; const at = new THREE.Vector3();
  return { group: g, sun, heightAt, get environment() { return envs[Object.keys(cfg.times).find((k) => cfg.times[k] === now)].texture; }, setTime, setDetail(k) { detail = cfg.lod[k]; frame = 0; },
    update(dt, s, bikePos, camera) {
      seaMat.uniforms.t.value += dt; wind.value += dt * 1.2; sunView.value.copy(sunFrom).transformDirection(camera.matrixWorldInverse); dome.position.copy(camera.position); sun.target.position.copy(bikePos); sun.position.copy(bikePos).addScaledVector(sunFrom, 30); setTufts(s); if (frame++ % 10 === 0) sortTrees(camera);
      if (now?.lamps) { const span = gap * 2, i = Math.round(s / span) % lampS.length, q = lampS[(i + lampS.length) % lampS.length], f = route.at(q, tmp); at.set(f.x + f.tz * (PD + 2.2), f.y + LH - .2, f.z - f.tx * (PD + 2.2)); near.position.copy(at); near.intensity = now.lamps * 90 * smooth(1 - Math.hypot(at.x - bikePos.x, at.z - bikePos.z) / Math.min(24, span * .5)); } else near.intensity = 0;
    },
    dispose() { scene.remove(g); sun.shadow.map?.dispose(); bin.forEach((x) => x.dispose()); } };
}
