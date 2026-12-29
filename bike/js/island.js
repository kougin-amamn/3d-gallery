// 島の一周道路: 海沿いの2車線、ガードレール、電柱と街路灯、山の斜面と木、海、空。形も絵もコードで作る。
// 道は時計回り。左側通行なので、バイクの左が海、右が山になる。
import * as THREE from 'three';
import { coastMap, seaMaterial, buildSeaside } from './seaside.js';
import { rng, clamp, smooth, mix, fbm, picture, dots, lineOf, createForest, createSky } from './world.js';

// ---------- 道の中心線。1m ごとの位置・向き・曲がりの強さ ----------
export function makeRoute(R) {
  const pts = []; for (let i = 0; i < 180; i++) { const a = i / 180 * Math.PI * 2; let r = R.radius, y = R.height; for (const [n, k, p] of R.bends) r += k * Math.sin(n * a + p); for (const [n, k, p] of R.slopes) y += k * Math.sin(n * a + p); pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  return lineOf(pts);
}

// 地面の高さ: d は道の中心からの横の距離(海側が +)
let beaches = [];     // [向き(rad), 広がり(rad)]
const beachAt = (x, z) => { const a = Math.atan2(z, x); let b = 0; for (const [c, w] of beaches) b = Math.max(b, smooth(1.6 - 1.6 * Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) / w)); return b; };
function landAt(x, z, d, y) {
  const n1 = fbm(x * .013 + 3, z * .013), n3 = fbm(x * .11, z * .11);
  if (d > 0) {
    const u = d - 5; if (u <= 0) return y - .06 * clamp((d - 3.7) / .4);
    const w = 13 + 34 * n1 * n1 * 1.6, t = clamp(u / w), e = smooth(t), bluff = mix(y - .06 - .16 * Math.min(u, 3), -4, e) + (n3 - .5) * 3.4 * smooth(u / 4) * (1 - t * .5), b = beachAt(x, z); if (!b) return bluff;
    const foot = 7 + y * .9, sand = u < foot ? mix(y - .06, 2.0, smooth(u / foot)) : Math.max(-4, 2.0 - (u - foot) * .085 - Math.max(0, u - foot - 30) * .06);      // 砂浜: 土手を下りると、なだらかに水の中まで続く
    return mix(bluff, sand + (n3 - .5) * .5 * smooth(u / 4), b);
  }
  const u = -d - 5.3; if (u <= 0) return y; return y + 1.5 * smooth(u / 2.6) + 40 * (1 - Math.exp(-((Math.max(0, u - 2.5) / 62) ** 1.35))) * (.55 + .9 * fbm(x * .017 + 11, z * .017 + 5)) + (n3 - .5) * 3 * smooth(u / 9);
}

export function buildIsland({ renderer, scene, route, cfg }) {
  beaches = cfg.coast.beaches; const bin = [], keep = (o) => (bin.push(o), o), g = new THREE.Group(); g.name = 'island'; scene.add(g);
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
  const paintLand = (x, y, z, d, steep = 0) => { const n = fbm(x * .06, z * .06), m = fbm(x * .4, z * .4); c1.copy(pal.grass).lerp(pal.dry, clamp((n - .42) * 2.6)).lerp(pal.deep, clamp((m - .55) * 2)); const bea = d > 0 ? beachAt(x, z) : 0, rock = d > 0 ? clamp((d - 7) / 5) * clamp(1.25 - n) * (1 - bea) : clamp((steep - .62) * 4); c1.lerp(pal.rock, clamp(rock)); { const top = 1.7 + bea * 1.1; if (y < top) c1.lerp(pal.sand, clamp((top - y) / 1)); } if (y < .35) c1.multiplyScalar(.68); c1.multiplyScalar(.82 + .36 * m); return [c1.r, c1.g, c1.b]; };
  const grain = keep(picture(512, 512, (c, S) => { const r = rng(7); c.fillStyle = '#c9c9c9'; c.fillRect(0, 0, S, S); dots(c, S, r, 240, 12, 54, ['rgba(150,150,150,.14)', 'rgba(240,240,240,.14)']); dots(c, S, r, 9000, .6, 2.4, ['rgba(110,110,110,.5)', 'rgba(250,250,250,.45)', 'rgba(170,170,170,.5)'], .4); }));
  const soil = std({ map: grain, bumpMap: grain, bumpScale: 1.4, vertexColors: true, roughness: 1, envMapIntensity: .55 }), out = [E + .28, E + .5, 4.5, 5.2, 6.2, 7.5, 9, 11, 13.5, 16], inn = [-16, -13, -10.5, -8.5, -7.2, -6.3, -5.7, -5.33];
  for (const pr of [out, inn]) put(sweep(pr.map((d) => [d, d === out[0] ? -.07 : 0]), { land: true, uScale: .22, vScale: .22, color: (x, y, z, d) => paintLand(x, y, z, d) }), soil);
  const HALF = cfg.size / 2, N = cfg.cells, pos = [], col = [], uv = [], idx = [], H = new Float32Array((N + 1) ** 2);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = -HALF + cfg.size * i / N, z = -HALF + cfg.size * j / N, far = Math.hypot(x, z) > route.far, q = far ? { d: 200, y: 8 } : route.side(x, z), h = far ? -4 : landAt(x, z, q.d, q.y), a = Math.abs(q.d); H[j * (N + 1) + i] = h; pos.push(x, h - (a < 13.5 ? 2.2 * (1 - smooth((a - 9) / 4.5)) : 0), z); uv.push(x * .22, z * .22); col.push(q.d); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, e = c + 1; if (Math.max(H[a], H[b], H[c], H[e]) > -3.9) idx.push(a, c, b, b, c, e); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals(); { const nn = tg.attributes.normal, cc = []; for (let i = 0; i < col.length; i++) cc.push(...paintLand(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], col[i], 1 - nn.getY(i) + .35)); tg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); } put(tg, soil);
  const heightAt = (x, z, hint) => { const q = route.side(x, z, hint); return landAt(x, z, q.d, q.y); };

  // ---- 海 ----
  const C = cfg.coast, islets = C.islets.map(([ang, out, r, h], i) => { let k = 0, best = 9; for (let q = 0; q < route.n; q += 4) { const e = Math.atan2(route.P[q].z, route.P[q].x) - ang, w = Math.abs(Math.atan2(Math.sin(e), Math.cos(e))); if (w < best) { best = w; k = q; } } const R = Math.hypot(route.P[k].x, route.P[k].z) + out; return { x: Math.cos(ang) * R, z: Math.sin(ang) * R, r, h, p: i * 2.1 }; });
  const sample = (x, z) => { const u = (x + HALF) / cfg.size * N, w = (z + HALF) / cfg.size * N; if (u < 0 || w < 0 || u >= N || w >= N) return -4; const i = Math.floor(u), j = Math.floor(w), k = j * (N + 1) + i; return mix(mix(H[k], H[k + 1], u - i), mix(H[k + N + 1], H[k + N + 2], u - i), w - j); };
  const seaMat = keep(seaMaterial(keep(coastMap(C, sample, islets)), C.span, C.shelf)), side = buildSeaside({ parent: g, keep, coast: C, islets, route });
  const sea = put(new THREE.CircleGeometry(1900, 64).rotateX(-Math.PI / 2), seaMat); sea.receiveShadow = false; sea.name = 'sea';
  const isl = keep(new THREE.MeshBasicMaterial({ fog: false })); for (const [a, r, w, h] of cfg.isles) { const pts = [new THREE.Vector2(-w, 0)]; for (let i = 1; i < 60; i++) { const u = i / 60, k = Math.sin(u * Math.PI) ** .8 * (.55 + .45 * fbm(u * 5 + a * 9, a)); pts.push(new THREE.Vector2(-w + 2 * w * u, h * k)); } pts.push(new THREE.Vector2(w, 0)); const m = put(new THREE.ShapeGeometry(new THREE.Shape(pts)), isl); m.position.set(Math.cos(a) * r, -1, Math.sin(a) * r); m.lookAt(0, -1, 0); m.receiveShadow = false; }

  // ---- 木(近い・中くらい・遠い の3段の細かさ) ----
  const forest = createForest({ parent: g, keep, bin, cfg }), { groups, wind, sunView, sunCol } = forest, r = rng(41);
  const tint = new THREE.Color(), addTree = (G, s, d, shore = false) => { const f = route.at(s, tmp), x = f.x + f.tz * d, z = f.z - f.tx * d, q = route.side(x, z); if (Math.abs(q.d) < 7.6) return; const y = landAt(x, z, q.d, q.y); if (y < 2) return; const h = mix(...G.T.height, r()), m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - .15, z), new THREE.Quaternion().setFromAxisAngle(UP, r() * 6.28), new THREE.Vector3(h * (.9 + r() * .25), h, h * (.9 + r() * .25))); tint.set(G.T.leaf).offsetHSL((r() - .5) * .03, (r() - .5) * .08, (r() - .5) * .07); G.list.push({ m, x, z, shore, c: tint.clone() }); };
  const pick = (sideKey) => { const W = groups.map((G) => G.T[sideKey]), sum = W.reduce((a, b) => a + b, 0); let t = r() * sum; for (let i = 0; i < W.length; i++) { t -= W[i]; if (t <= 0) return groups[i]; } return groups[0]; };
  for (let i = 0; i < cfg.treeCount.hill; i++) { const s = r() * route.length; if (fbm(s * .02, 5) < .34) continue; addTree(pick('hill'), s, -(8.2 + r() ** 1.5 * 95)); } for (let i = 0; i < cfg.treeCount.shore; i++) { const s = r() * route.length; if (fbm(s * .03, 9) > .5) addTree(pick('shore'), s, 8.4 + r() * 5, true); }
  forest.finish();

  // ---- 道ばたの草(バイクのまわりだけに置き、進んだ分だけ前へ送る) ----
  const bg = keep(new THREE.BufferGeometry()), bp = [], bn = []; for (let b = 0; b < 9; b++) { const a = b * 2.4, q = .03 + (b % 3) * .025, h = .16 + (b * 5 % 7) * .02, x = Math.cos(a) * q, z = Math.sin(a) * q, w = .009, c = Math.cos(a + 1.57) * w, s = Math.sin(a + 1.57) * w; bp.push(x - c, 0, z - s, x + c, 0, z + s, x * 3, h, z * 3); bn.push(0, 1, 0, 0, 1, 0, 0, 1, 0); } bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
  const bladeM = std({ roughness: 1, side: THREE.DoubleSide, envMapIntensity: .6 }); bladeM.onBeforeCompile = (q) => { q.vertexShader = q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed *= smoothstep(52., 30. + 14. * fract(instanceMatrix[3].x * 7.3), distance(instanceMatrix[3].xyz, cameraPosition));'); }; bladeM.customProgramCacheKey = () => 'island-blade';      // 先の草は少しずつ伸びて現れる
  const NT = cfg.tufts, WIN = 84, tufts = new THREE.InstancedMesh(bg, bladeM, NT), T0 = [], scl = new THREE.Vector3(), eul = new THREE.Euler(); tufts.frustumCulled = false; tufts.receiveShadow = true; g.add(tufts); bin.push(tufts);
  for (let i = 0; i < NT; i++) { const sea2 = r() < .55, a = .7 + r() * 1.1; T0.push({ o: r() * WIN, d: sea2 ? 4.0 + r() ** 1.5 * 5 : -(5.5 + r() ** 1.4 * 6), a, h: a * (.45 + r() * .8), y: r() * 6.28, at: null }); tufts.setColorAt(i, tint.setHSL(.18 + r() * .08, .32 + r() * .2, .13 + r() * .13)); }
  function setTufts(s) { let dirty = false; T0.forEach((q, i) => { const k = Math.round((s + 14 - q.o) / WIN), at = q.o + k * WIN; if (at === q.at) return; q.at = at; dirty = true; const f = route.at(at, tmp), x = f.x + f.tz * q.d, z = f.z - f.tx * q.d; tufts.setMatrixAt(i, M.compose(v.set(x, landAt(x, z, q.d, f.y) - .015, z), Q.setFromEuler(eul.set(0, q.y, 0)), scl.set(q.a, q.h, q.a))); }); if (dirty) tufts.instanceMatrix.needsUpdate = true; }

  // ---- 空と光 ----
  const sky = createSky({ renderer, scene, parent: g, keep, cfg }), { sun, sunFrom, dome } = sky; let now = null;
  function setTime(id) {
    const t = now = sky.set(id); isl.color.set(t.isles); sunCol.value.set(t.sun.color).multiplyScalar(t.sun.intensity * .30); sky.tintSea(seaMat.uniforms, t); side.setTime(t);
    lampMat.emissiveIntensity = t.lamps * 7; poolMat.opacity = t.lamps * .5; poolMesh.visible = t.lamps > 0; eye.emissiveIntensity = .2 + t.lamps * .7; board.emissiveIntensity = t.lamps * .22;
  }
  let frame = 0; const at = new THREE.Vector3();
  return { group: g, sun, heightAt, get environment() { return sky.environment; }, setTime, setDetail(k) { forest.setDetail(k); frame = 0; },
    update(dt, s, bikePos, camera) {
      seaMat.uniforms.t.value += dt; side.update(dt); wind.value += dt * 1.2; sunView.value.copy(sunFrom).transformDirection(camera.matrixWorldInverse); dome.position.copy(camera.position); sun.target.position.copy(bikePos); sun.position.copy(bikePos).addScaledVector(sunFrom, 30); setTufts(s); if (frame++ % 10 === 0) forest.sort(camera);
      if (now?.lamps) { const span = gap * 2, i = Math.round(s / span) % lampS.length, q = lampS[(i + lampS.length) % lampS.length], f = route.at(q, tmp); at.set(f.x + f.tz * (PD + 2.2), f.y + LH - .2, f.z - f.tx * (PD + 2.2)); near.position.copy(at); near.intensity = now.lamps * 90 * smooth(1 - Math.hypot(at.x - bikePos.x, at.z - bikePos.z) / Math.min(24, span * .5)); } else near.intensity = 0;
    },
    dispose() { scene.remove(g); sun.shadow.map?.dispose(); bin.forEach((x) => x.dispose()); } };
}
