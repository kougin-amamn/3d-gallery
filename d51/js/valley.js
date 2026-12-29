// 景色: 上越線・利根川沿いの谷。形と光の焼き込みは tools/build_valley.py、木は tools/trees.py(Blender)で作ったもの
// 1周 1600m を 80m ずつのかたまりに分け、走った距離に合わせて前から後ろへ流す。奥の山は動かさない
import * as THREE from 'three';

const TYPES = { float32: Float32Array, int16: Int16Array, uint16: Uint16Array, int8: Int8Array, uint8: Uint8Array };

// ---------- 読み込み ----------
// 圧縮が効くように並べ替えてある配列を元に戻す(tools/build_valley.py の put と対)
function decode(a, buf) {
  const T = TYPES[a.t]; if (!a.e) return new T(buf, a.o, a.n);
  const out = new T(a.n), b = new Uint8Array(buf, a.o, a.n * T.BYTES_PER_ELEMENT), n = a.n, two = T.BYTES_PER_ELEMENT === 2, at = two ? (i) => b[i] | b[i + n] << 8 : (i) => b[i];
  if (a.e === 'hw') { for (let k = 0; k < a.start.length - 1; k++) { let hw = 0; for (let i = a.start[k]; i < a.start[k + 1]; i++) { const v = hw - at(i); out[i] = v; if (v >= hw) hw = v + 1; } } return out; }
  const w = a.w, m = n / w; for (let c = 0; c < w; c++) { let s = 0; for (let i = 0; i < m; i++) { const v = at(c * m + i); s = a.d ? s + v : v; out[i * w + c] = s; } }
  return out;
}
export async function loadValley(cfg, small = false, onProgress = () => {}) {   // small: スマホ用の小さい絵
  // 先に: 地形・川・橋・山・木の絵。あとから: 草・稲・近くの立体の木(near が終わったら Valley.addNear で足す)
  const first = Object.entries(cfg.textures).filter(([, t]) => !t.later), later = Object.entries(cfg.textures).filter(([, t]) => t.later);
  let done = 0; const step = () => onProgress(++done / (first.length + 1));
  const tex = {}, loader = new THREE.TextureLoader();
  const image = async ([k, t]) => {
    const x = await loader.loadAsync(small && t.small ? t.small : t.url); x.flipY = false; x.colorSpace = THREE.NoColorSpace; x.anisotropy = t.aniso ?? 4;
    x.wrapS = t.wrap?.includes('s') ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; x.wrapT = t.wrap?.includes('t') ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex[k] = x; step();
  };
  const bin = async (url) => {
  const res = await fetch(url); if (!res.ok) throw new Error('景色のデータを読めません');
  let buf = await res.arrayBuffer();
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();   // 配信側がほどいて渡す場合もあるので中身で見分ける
  return buf; };
  const jobs = first.map(image), core = bin(cfg.data);
  const man = await (await fetch(cfg.manifest)).json();
  step(); await Promise.all(jobs);
  const bufs = [await core], arr = (k) => decode(man.arrays[k], bufs[man.arrays[k].f]);
  const near = async () => { const [b] = await Promise.all([bin(cfg.dataNear), ...later.map(image)]); bufs[1] = b; };
  return { man, arr, tex, near };
}

// ---------- 共通の光 ----------
const LIGHT_PARS = /* glsl */`
uniform vec3 uSky; uniform vec3 uGnd; uniform float uEve; uniform float uSnow; uniform float uTime; uniform vec3 uSunV; uniform vec3 uSunC; uniform float uBare; uniform float uDesat;
float aoF = 1.0, shF = 1.0; vec3 backF = vec3(0.0);
const vec3 SNOW = vec3(0.80, 0.85, 0.93);
float crisp(float v, float mid, float k) { return max(0.06, (v - mid) * k + mid); }   // 明暗の差を強める(縮んだ絵がぼんやりするのを補う)
vec3 toLin(vec3 c) { return c * c * (c * 0.305 + 0.682) + c * 0.0125; }
`;
const LIGHT_END = /* glsl */`#include <lights_fragment_end>
{ vec3 wn = inverseTransformDirection(normal, viewMatrix);
  reflectedLight.directDiffuse = reflectedLight.directDiffuse * shF + backF * uSunC * shF;
  reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * aoF + diffuseColor.rgb * mix(uGnd, uSky, wn.y * 0.5 + 0.5) * aoF; }`;

function lambert(U, { vPars = '', vBegin = '', vNormal = '', vProject = '', fPars = '', fColor = '', fNormal = '', uniforms = {}, key, ...opt }) {
  const m = new THREE.MeshLambertMaterial(opt);
  if (opt.alphaToCoverage) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });   // 画面の不透明度は変えない(縁がページの背景と混ざって白く光るのを防ぐ)
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = vPars + '\n' + s.vertexShader;
    if (vNormal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vNormal);
    if (vBegin) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vBegin);
    if (vProject) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', vProject).replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(w, 1.0);');
    s.fragmentShader = LIGHT_PARS + fPars + '\n' + s.fragmentShader
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{' + fNormal + '}\n{' + fColor + '}\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), uDesat);')
      .replace('#include <lights_fragment_end>', LIGHT_END);
  };
  m.customProgramCacheKey = () => 'valley-' + key;
  return m;
}
// 遠くなって絵が縮むと細い葉が消えるので、そのぶん形を太らせる。境目は MSAA に合わせてなめらかに
const ALPHA = /* glsl */`
float cover(float a, vec2 uv, vec2 size) { vec2 dx = dFdx(uv * size), dy = dFdy(uv * size); float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); a *= 1.0 + lod * 0.22; return clamp((a - 0.42) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0); }
`;

// 近くの木は立体、遠くの木は絵の板。境目の数メートルは、細かい網目で少しずつ入れ替える
const FADE = 'float nearFade(vec3 w) { float d = length(w + vec3(uShift, 0.0, 0.0) - uNear.xyz); return uNear.w > 0.0 ? smoothstep(uNear.w * 0.72, uNear.w, d) : 1.0; }\n';
const DITHER = '\nfloat dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }';

export class Valley {
  constructor(data, cfg, seasons) {
    this.cfg = cfg; this.seasons = seasons; this.data = data; const { man, arr, tex } = data; this.man = man;
    this.P = man.loop; this.group = new THREE.Group(); this.group.name = 'valley'; this.dist = 0; this.lodDirty = true; this.mats = []; this.geos = [];
    const v = (x) => ({ value: x });
    this.U = { uSky: v(new THREE.Color()), uGnd: v(new THREE.Color()), uEve: v(0), uSnow: v(0), uTime: v(0), uSunV: v(new THREE.Vector3(0, 1, 0)), uSunC: v(new THREE.Color()), uBare: v(0), uDesat: v(0) };
    this.uDist = v(0); this.uNear = v(new THREE.Vector4(0, 0, 0, 0)); this.uShift = v(0); this.lodDist = 0; this.uNight = v(0);
    this.G = { uLight: v(tex.light), uGround: v(tex.ground), uDetail: v(tex.detail), uCanopy: v(tex.canopy), uTile: v(new THREE.Vector4(man.s0, this.P, man.zMax, 0)),
      cGrass: v(new THREE.Color()), cGrass2: v(new THREE.Color()), cPad: v(new THREE.Color()), cPad2: v(new THREE.Color()), cGravel: v(new THREE.Color()), cForest: v(new THREE.Color()), cForest2: v(new THREE.Color()), cCedar: v(new THREE.Color()), cRoad: v(new THREE.Color()), uPeak: v(new THREE.Vector2(9999, 9999)) };
    this.chunks = Array.from({ length: man.chunks }, (_, k) => { const g = new THREE.Group(); g.userData.s = man.s0 + man.chunk * (k + 0.5); this.group.add(g); return g; });
    this.makeTerrain(arr); this.makeStatic(arr); this.makeWater(arr, tex); this.makeTrees(arr, tex); this.makeFar(arr);
    this.grass = []; this.rice = []; this.near = []; this.nearGroup = new THREE.Group(); this.group.add(this.nearGroup); this.cardUniforms();
    this.scroll(0);
  }

  mat(m) { this.mats.push(m); return m; }
  geo(g) { this.geos.push(g); return g; }
  add(k, geo, mat, name, order = 0) { const o = new THREE.Mesh(this.geo(geo), mat); o.name = name; o.renderOrder = order; o.matrixAutoUpdate = true; this.chunks[k].add(o); return o; }

  // ---------- 地面 ----------
  makeTerrain(arr) {
    const { man } = this, z = arr('terrain_z'), H = arr('terrain_h'), N = arr('terrain_n'), nz = z.length, nq = man.chunk / man.dx;
    const mat = this.mat(lambert(this.U, { key: 'ground', uniforms: { ...this.G },
      vPars: 'attribute float aS; varying vec2 vTile; varying vec3 vW;', vBegin: 'vTile = vec2(aS, position.z); vW = transformed;',
      fPars: `varying vec2 vTile; varying vec3 vW; uniform sampler2D uLight, uGround, uDetail, uCanopy; uniform vec4 uTile; uniform vec3 cGrass, cGrass2, cPad, cPad2, cGravel, cForest, cForest2, cCedar, cRoad;`,
      fColor: /* glsl */`
        vec2 tu = vec2((vTile.x - uTile.x) / uTile.y, (vTile.y + uTile.z) / (2.0 * uTile.z));
        vec3 L = texture2D(uLight, tu).rgb; vec4 A = texture2D(uGround, tu);
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        vec3 d1 = texture2D(uDetail, vTile / 4.0, -0.5).rgb, d2 = texture2D(uDetail, vTile / 25.0 + 0.37, -0.5).rgb, d3 = texture2D(uDetail, vTile / 160.0).rgb;
        float far1 = smoothstep(20.0, 110.0, vViewPosition.z);
        float gr = mix(d1.r, 0.5, far1 * 0.7);
        vec3 c = mix(cGrass, cGrass2, smoothstep(0.35, 0.72, d2.b * 0.55 + d3.b * 0.5)) * (0.05 + 1.85 * gr) * (0.62 + 0.76 * d2.r);
        // 土手・急な所は土が見える
        float steep = smoothstep(0.90, 0.72, wn.y); c = mix(c, vec3(0.115, 0.085, 0.052) * (0.6 + 0.8 * d1.b), steep * smoothstep(0.42, 0.62, d2.b) * 0.8 * (1.0 - A.b));
        // 田んぼ
        vec3 pd = mix(cPad, cPad2, d2.b) * (0.7 + 0.6 * d1.b); c = mix(c, pd, smoothstep(0.35, 0.65, A.g));
        // 森の地面と、木のすき間を埋める樹冠の絵
        vec3 cn = texture2D(uCanopy, vTile / 100.0).rgb; vec3 fc = mix(cForest, cCedar, step(0.55, cn.g)) * (0.25 + cn.r * 0.9);
        c = mix(c, fc, A.b * 0.92);
        // 河原
        float gv = smoothstep(0.30, 0.62, A.r + (d2.b - 0.5) * 0.35); vec3 gc = cGravel * (0.35 + 1.15 * mix(d1.g, d2.g, 0.35 + 0.3 * far1)) * (0.85 + 0.3 * d3.b); gc *= mix(0.55, 1.0, smoothstep(-11.55, -11.15, vW.y)); c = mix(c, gc, gv);
        // 線路わきのこぼれたバラストと道
        float by = smoothstep(3.5, 2.5, abs(vTile.y) + (d1.b - 0.5) * 1.2) * (1.0 - gv); c = mix(c, vec3(0.13, 0.115, 0.095) * (0.4 + 1.1 * texture2D(uDetail, vTile / 1.6).g), by);
        c = mix(c, cRoad * (0.75 + 0.5 * d1.g), smoothstep(0.35, 0.75, 1.0 - A.a));
        // 雪
        float sn = uSnow * smoothstep(0.45, 0.80, wn.y + (d1.b - 0.5) * 0.25) * (1.0 - 0.55 * A.b) * mix(1.0, smoothstep(-11.5, -11.2, vW.y), gv) * (1.0 - 0.6 * by); c = mix(c, SNOW * (0.90 + 0.2 * d2.b), sn);
        diffuseColor.rgb = c; aoF = 0.25 + 0.75 * L.r; shF = mix(L.g, L.b, uEve); shF = mix(shF, 1.0, uBare * 0.35 * A.b);` }));
    mat.name = 'ground';
    // 遠いかたまりは、進む向きの刻みを粗くする。となりとの境目は全部の点を使うので、すき間は出ない
    this.groundIndex = [1, 2, 4].map((st) => { const idx = new Uint16Array(nq / st * (nz - 1) * 6); let q = 0;
      for (let i = 0; i < nq; i += st) for (let j = 0; j < nz - 1; j++) { const a = i * nz + j, b = a + nz * st; idx[q++] = a; idx[q++] = a + 1; idx[q++] = b + 1; idx[q++] = a; idx[q++] = b + 1; idx[q++] = b; }
      return new THREE.BufferAttribute(idx, 1); });
    this.ground = []; const ib = this.groundIndex[0];
    for (let k = 0; k < man.chunks; k++) {
      const n = (nq + 1) * nz, p = new Float32Array(n * 3), s = new Float32Array(n), base = k * nq * nz;
      for (let i = 0; i <= nq; i++) for (let j = 0; j < nz; j++) { const o = i * nz + j; p[o * 3] = i * man.dx - man.chunk / 2; p[o * 3 + 1] = H[base + o]; p[o * 3 + 2] = z[j]; s[o] = man.s0 + k * man.chunk + i * man.dx; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1)); g.setAttribute('normal', new THREE.BufferAttribute(N.subarray(base * 3, (base + n) * 3), 3, true)); g.setIndex(ib);
      const m = this.add(k, g, mat, 'ground'); m.receiveShadow = true; this.ground[k] = m;
    }
  }

  // ---------- 橋・家・柱・石 ----------
  makeStatic(arr) {
    const p = arr('stat_p'), n = arr('stat_n'), c = arr('stat_c'), a = arr('stat_a'), t = arr('stat_t'), st = this.man.arrays.stat_p.start, ix = arr('stat_i'), is = this.man.arrays.stat_i.start; this.stat = [];
    const mat = this.mat(lambert(this.U, { key: 'static', side: THREE.DoubleSide, uniforms: { uNight: this.uNight, uDetail: this.G.uDetail },
      vPars: 'attribute vec4 aCol; attribute vec4 aLit; attribute vec4 aT; varying vec4 vC; varying vec3 vLt; varying vec3 vP; varying vec3 vT; flat varying float vK;', vBegin: 'vT = aT.xyz * 0.001; vK = aT.w; vC = aCol; vLt = aLit.rgb; transformed *= 0.01; vP = transformed;',
      fPars: 'varying vec4 vC; varying vec3 vLt; varying vec3 vP; varying vec3 vT; flat varying float vK; uniform float uNight; uniform sampler2D uDetail; vec2 bump = vec2(0.0); float rvt = 0.0;',
      // 鋲: 板に沿った座標(m)から丸い頭を並べ、向きを少し変えて光らせる
      fNormal: /* glsl */`if (vK > 0.5 && vK < 4.5 && abs(vK - 2.0) > 0.4) {
        vec2 g; if (vK > 3.5) g = (fract(vT.xy / 0.125 + 0.5) - 0.5) * 0.125; else { g.x = (fract(vT.x / 0.11) - 0.5) * 0.11; g.y = vK < 1.5 ? abs(vT.y) - (vT.z - 0.045) : vT.y; }
        float px = max(fwidth(vT.x), fwidth(vT.y)), r = 0.021, l = length(g), k = 1.0 - smoothstep(0.012, 0.030, px);
        if (k > 0.0) { rvt = (1.0 - smoothstep(r - px, r + px, l)) * k; vec2 b = g / r * rvt; if (vK < 1.5) b.y *= sign(vT.y);
          vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition); vec2 u1 = dFdx(vT.xy), u2 = dFdy(vT.xy); float det = u1.x * u2.y - u1.y * u2.x;
          if (abs(det) > 1e-12) { vec3 T = normalize((p1 * u2.y - p2 * u1.y) * sign(det)), B = normalize((p2 * u1.x - p1 * u2.x) * sign(det)); normal = normalize(normal + (T * b.x + B * b.y) * 0.85); } } }`,
      fColor: /* glsl */`
        vec3 wn = inverseTransformDirection(normal, viewMatrix); vec3 aw = abs(wn); vec2 uv = aw.y > 0.7 ? vP.xz : aw.x > aw.z ? vP.zy : vP.xy;
        float d = texture2D(uDetail, uv / 6.0).b, d1 = texture2D(uDetail, uv * vec2(1.0, 0.22) / 2.4).b;
        vec3 c0 = toLin(vC.rgb); diffuseColor.rgb = c0 * (0.72 + 0.35 * d + 0.25 * d1);
        if (vK > 0.5 && vK < 4.5) {   // 塗装した鉄: むらは弱く、流れ汚れ・すき間の黒ずみ・縁と鋲まわりのさび
          float f = texture2D(uDetail, uv / 1.3).b, sk = texture2D(uDetail, vec2((vP.x + vP.z * 1.7) / 1.1, vP.y / 9.0)).b, ed = vK < 3.5 ? smoothstep(0.035, 0.0, vT.z - abs(vT.y)) : 0.0;
          vec3 c = c0 * (0.90 + 0.20 * d); c *= mix(1.0, 0.86, smoothstep(0.42, 0.82, sk) * (1.0 - aw.y)); c *= mix(0.62, 1.0, smoothstep(0.10, 0.65, vLt.r));
          float ru = smoothstep(0.70, 0.84, f * 0.65 + d * 0.35 + ed * 0.09 + (0.4 - vLt.r) * 0.08); c = mix(c, vec3(0.105, 0.050, 0.026) * (0.6 + 0.9 * f), ru * 0.45);
          c = mix(c, vec3(0.12, 0.115, 0.10), smoothstep(0.6, 1.0, wn.y) * 0.30 * smoothstep(0.35, 0.65, d)); c *= 1.0 + rvt * 0.10; diffuseColor.rgb = c;
          vec3 hv = normalize(normalize(vViewPosition) + uSunV); backF = vec3(0.10) * pow(max(dot(normal, hv), 0.0), 28.0) * (1.0 - ru);
        } else if (vK > 5.5) {   // 石: 水ぎわはぬれて暗く、上は乾いて明るい
          float f = texture2D(uDetail, uv / 1.1).b; vec3 c = c0 * (0.62 + 0.45 * d + 0.40 * f); c *= mix(0.42, 1.0, smoothstep(-11.52, -11.30, vP.y + (f - 0.5) * 0.12)); c = mix(c, vec3(0.045, 0.055, 0.028), smoothstep(-11.40, -11.62, vP.y) * 0.5); diffuseColor.rgb = c;
        } else if (vK > 4.5) {   // コンクリート: 型枠の継ぎ目、雨だれ、水ぎわの黒ずみとこけ
          float f = texture2D(uDetail, uv / 1.7).b, sk = texture2D(uDetail, vec2((vP.x + vP.z) / 2.3, vP.y / 16.0)).b, wall = 1.0 - smoothstep(0.4, 0.8, aw.y), y = fract(vP.y / 0.9), jl = smoothstep(0.018, 0.006, min(y, 1.0 - y) * 0.9) * wall;
          vec3 c = c0 * (0.80 + 0.28 * d + 0.14 * f); c *= 1.0 - 0.30 * jl; c *= mix(1.0, 0.74, smoothstep(0.40, 0.80, sk) * wall * smoothstep(-14.0, -7.0, vP.y)); c = mix(c, vec3(0.060, 0.068, 0.042), smoothstep(-9.6, -11.4, vP.y + (d - 0.5) * 2.2) * 0.72); diffuseColor.rgb = c;
        }
        float sn = uSnow * smoothstep(0.45, 0.8, wn.y + (d - 0.5) * 0.3); diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, sn);
        aoF = 0.22 + 0.78 * vLt.r; shF = mix(vLt.g, vLt.b, uEve); totalEmissiveRadiance += vec3(1.0, 0.62, 0.28) * step(0.5, vC.a) * uNight;` }));
    mat.name = 'static';
    for (let k = 0; k < this.man.chunks; k++) {
      const [i, e] = [st[k], st[k + 1]]; if (e <= i) continue; const g = new THREE.BufferGeometry(), sub = (x, w) => x.subarray(i * w, e * w);
      g.setAttribute('position', new THREE.BufferAttribute(sub(p, 4), 4)); g.setAttribute('normal', new THREE.BufferAttribute(sub(n, 4), 4, true)); g.setAttribute('aCol', new THREE.BufferAttribute(sub(c, 4), 4, true)); g.setAttribute('aLit', new THREE.BufferAttribute(sub(a, 4), 4, true)); g.setAttribute('aT', new THREE.BufferAttribute(sub(t, 4), 4));
      g.setIndex(new THREE.BufferAttribute(ix.subarray(is[k], is[k + 1]), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 125); const m = this.add(k, g, mat, 'static'); m.receiveShadow = true; this.stat[k] = m;
    }
    const w = arr('wire'), ws = this.man.arrays.wire.start, wm = this.mat(new THREE.LineBasicMaterial({ color: '#15171a', transparent: true, opacity: 0.8 })); this.wireMat = wm;
    for (let k = 0; k < this.man.chunks; k++) { const g = this.geo(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(w.subarray(ws[k] * 3, ws[k + 1] * 3), 3)); const l = new THREE.LineSegments(g, wm); l.name = 'wire'; this.chunks[k].add(l); }
  }

  // ---------- 川と、水を張った田 ----------
  makeWater(arr, tex) {
    const { man } = this;
    this.W = { ...this.U, uDist: this.uDist, uStream: { value: tex.stream }, uWaves: { value: tex.waves }, cGravel: this.G.cGravel, uWater: { value: man.waterY }, uDetail: this.G.uDetail, uLight: this.G.uLight, uTile: this.G.uTile, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uHill: { value: new THREE.Color() }, uSunW: { value: new THREE.Vector3(0, 1, 0) }, uDeep: { value: new THREE.Color(this.cfg.water.deep) }, uShallow: { value: new THREE.Color(this.cfg.water.shallow) }, uMud: { value: new THREE.Color(this.cfg.water.mud) } };
    const mk = (still) => this.mat(new THREE.ShaderMaterial({ fog: true, uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), this.W), defines: still ? { STILL: 1 } : {},
      vertexShader: /* glsl */`uniform float uDist; varying vec3 vW; varying vec2 vS;
        #ifndef STILL
          attribute vec4 aR; attribute vec4 aF; varying vec4 vR; varying vec4 vF; uniform float uWater;
        #endif
        #include <fog_pars_vertex>
        void main() {
          #ifdef STILL
            vec4 w = modelMatrix * vec4(position, 1.0);
          #else
            vec4 w = modelMatrix * vec4(aR.x, uWater, aR.y, 1.0); vR = aR; vF = vec4(aF.xy * 0.001, normalize(aF.zw));
          #endif
          vW = w.xyz; vS = vec2(w.x + uDist, w.z); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`uniform vec4 uTile; uniform sampler2D uStream, uWaves, uLight, uDetail; uniform vec3 uTop, uHor, uHill, uSunW, uDeep, uShallow, uMud, uSky, uSunC, cGravel; uniform float uTime, uEve;
        varying vec3 vW; varying vec2 vS;
        #include <common>
        #include <fog_pars_fragment>
        #ifndef STILL
          varying vec4 vR; varying vec4 vF;
        #endif
        void main() {
          vec2 tu = vec2((vS.x - uTile.x) / uTile.y, (vS.y + uTile.z) / (2.0 * uTile.z)); vec3 L = texture2D(uLight, tu).rgb; float sh = mix(L.g, L.b, uEve);
          vec3 V = normalize(cameraPosition - vW); float dc = length(cameraPosition - vW); vec3 li = uSunC * max(uSunW.y, 0.0) * sh + uSky * (0.3 + 0.7 * L.r); vec3 n, c;
          #ifdef STILL
            vec2 w = texture2D(uWaves, vS / 3.1 + uTime * 0.012).rg - 0.5; n = normalize(vec3(w.x * 0.05, 1.0, w.y * 0.05)); vec3 base = uMud * (0.8 + 0.4 * texture2D(uWaves, vS / 19.0).b);
            vec3 r = reflect(-V, n); r.y = abs(r.y) + 0.004; vec3 sky = mix(uHor, uTop, pow(r.y, 0.45));
            { vec2 cu = r.xz / (r.y + 0.25) * 0.16 + vS * 0.0016; float cl = smoothstep(0.46, 0.66, texture2D(uDetail, cu).b * 0.75 + texture2D(uDetail, cu * 2.7).b * 0.25); sky = mix(sky * 0.9, vec3(dot(uHor, vec3(0.34))) * 1.25, cl * 0.8); }   // 雲が映る
            float hill = smoothstep(0.30, 0.14, r.y + 0.10 * (texture2D(uWaves, vec2(atan(r.z, r.x) * 0.8, 0.3)).b - 0.5)); vec3 rc = mix(sky, uHill, hill * 0.86);
            rc += uSunC * pow(max(dot(r, uSunW), 0.0), 420.0) * 9.0 * sh;
            float F = min(1.0, (0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0)) * 1.3 + 0.16);   // 浅く張った水は空を明るく映す
            c = mix(base * li, rc, F);
          #else
            // 川の座標 q=(横, 流れ) で模様を流す。流れに沿って伸ばし、速さの違う層を重ねる
            vec2 q = vR.zw; float dep = max(vF.x, 0.0), A = clamp(vF.y, 0.0, 1.0), rough = mix(0.42, 1.0, A), t = uTime; vec2 T = vF.zw, N = vec2(-T.y, T.x);
            vec3 s1 = texture2D(uStream, vec2(q.x / 16.0, (q.y - t * 1.10) / 32.0)).rgb, s2 = texture2D(uStream, vec2(q.x / 6.4 + 0.31, (q.y - t * 1.45) / 10.6667)).rgb, s3 = texture2D(uStream, vec2(-q.x / 2.1333, (q.y - t * 0.85) / 3.2)).rgb;
            vec2 g = ((s1.rg - 0.5) * vec2(0.9, 0.55) + (s2.rg - 0.5) * vec2(0.8, 0.6) + (s3.rg - 0.5) * vec2(0.45, 0.4) * smoothstep(60.0, 12.0, dc)) * rough * smoothstep(-0.02, 0.12, dep) * mix(1.25, 2.1, smoothstep(25.0, 110.0, dc));
            vec2 gw = N * g.x + T * g.y; n = normalize(vec3(-gw.x, 1.0, -gw.y));
            // 川底: 石が透けて見え、深いほど青緑に沈む。水面の傾きでゆらぐ
            float path = dep * (1.0 + 0.8 / max(V.y, 0.35)); vec2 bp = vS - V.xz / max(V.y, 0.3) * dep * 0.45 + gw * dep * 1.6;
            float st = mix(texture2D(uDetail, bp / 4.0).g, texture2D(uDetail, bp / 11.0 + 0.2).g, 0.45); vec3 bed = cGravel * (0.16 + 0.66 * st) * mix(vec3(1.0), vec3(0.72, 0.74, 0.52), smoothstep(0.05, 0.5, dep) * 0.75);
            float ca = texture2D(uStream, vec2(q.x / 3.2, (q.y - t * 0.35) / 4.0)).b * texture2D(uStream, vec2(-q.x / 4.0 + 0.4, (q.y - t * 0.55) / 5.3333)).b; bed *= 1.0 + sh * 0.9 * (ca - 0.25) * smoothstep(0.02, 0.2, dep) * smoothstep(1.2, 0.4, dep);
            vec3 tr = exp(-path * vec3(0.88, 0.52, 0.68)); vec3 body = bed * tr * li + mix(uShallow, uDeep, smoothstep(0.1, 1.3, dep)) * (1.0 - tr) * li;
            // 映り込み: 空・雲と、谷の両側の森(上の縁は木の形にぎざぎざ)
            vec3 r = reflect(-V, n); r.y = abs(r.y) + 0.004; vec3 sky = mix(uHor, uTop, pow(r.y, 0.45)); { vec2 cu = r.xz / (r.y + 0.25) * 0.16; sky = mix(sky, vec3(dot(uHor, vec3(0.34))) * 1.15, smoothstep(0.46, 0.68, texture2D(uDetail, cu).b) * 0.6); }
            float az = atan(r.z, r.x), side = abs(r.z) / (length(r.xz) + 1e-3), top = 0.13 + 0.30 * side + 0.10 * (texture2D(uDetail, vec2(az * 0.55, 0.3)).b - 0.5) + 0.035 * (texture2D(uDetail, vec2(az * 4.0, 0.7)).r - 0.5);
            float hill = smoothstep(top + 0.03, top - 0.03, r.y); vec3 rc = mix(sky, uHill * (0.55 + 0.9 * texture2D(uDetail, vec2(az * 2.5, r.y * 2.2)).r) * mix(0.7, 1.15, smoothstep(0.0, top, r.y)), hill * 0.94);
            float gl = smoothstep(120.0, 20.0, dc); rc += uSunC * (pow(max(dot(r, uSunW), 0.0), mix(60.0, 380.0, gl)) * mix(0.8, 7.0, gl)) * sh * (1.0 - hill * 0.0);
            float F = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0); F = F / (1.0 + 1.4 * rough * F);   // 波立つ面は、浅い角度でも鏡になりきらない
            c = mix(body, rc, F * smoothstep(0.0, 0.05, dep + 0.02));
            // 泡: 瀬・石のまわり・橋脚の下流。細かい筋が重なり、濃い所ほど白く残る
            float f1 = texture2D(uStream, vec2(q.x / 9.1429, (q.y - t * 1.35) / 21.3333)).b, f2 = texture2D(uStream, vec2(q.x / 3.5556 + 0.5, (q.y - t * 1.05) / 8.0)).b, f3 = texture2D(uStream, vec2(-q.x / 1.28, (q.y - t * 1.2) / 2.1333)).b;
            float fp = f1 * 0.42 + f2 * 0.36 + f3 * 0.22, th = 0.90 - A * 0.56, fm = smoothstep(th - 0.08, th + 0.18, fp) * smoothstep(0.04, 0.25, A) * smoothstep(0.0, 0.06, dep); fm = max(fm, 0.35 * smoothstep(0.62, 0.80, fp) * smoothstep(0.10, 0.02, dep) * step(0.004, dep));   // 岸ぎわの細い泡
            c = mix(c, vec3(0.74, 0.79, 0.80) * li * (0.78 + 0.32 * f3), fm * (0.55 + 0.4 * f2)); c = mix(c, body * 0.6 + vec3(0.30, 0.40, 0.38) * li * 0.4, 0.35 * A * (1.0 - fm));   // 泡を含んだ水は白っぽく濁る
          #endif
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` }));
    this.waterMat = mk(false); this.padMat = mk(true);
    // 稲の上面: 列のすき間から地面が見えて生け垣のようになるのを防ぐ
    this.topMat = this.mat(lambert(this.U, { key: 'ricetop', uniforms: { ...this.G, uDist: this.uDist, cEar: this.riceTop = { value: new THREE.Color() } }, vPars: 'varying vec2 vS; uniform float uDist;', vNormal: 'objectNormal = vec3(0.0, 1.0, 0.0);', vBegin: 'vS = (modelMatrix * vec4(position, 1.0)).xz + vec2(uDist, 0.0);',
      fPars: 'varying vec2 vS; uniform sampler2D uLight, uDetail; uniform vec4 uTile; uniform vec3 cEar;',
      fColor: 'vec3 L = texture2D(uLight, vec2((vS.x - uTile.x) / uTile.y, (vS.y + uTile.z) / (2.0 * uTile.z))).rgb; vec3 a = texture2D(uDetail, vS * vec2(0.6, 1.5) / 3.0).rgb; float b = texture2D(uDetail, vS / 37.0).b; diffuseColor.rgb = cEar * (0.15 + 0.95 * a.r) * (0.75 + 0.5 * b); aoF = 0.3 + 0.6 * L.r; shF = mix(L.g, L.b, uEve);' })); this.pads = [];
    const rp = arr('river_p'), rd = arr('river_d'), { rows, cols } = man.arrays.river_p, nv = rows * cols, idx = [];
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + cols; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    const ri = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    for (let k = 0; k < man.chunks; k++) { const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(rp.subarray(k * nv * 4, (k + 1) * nv * 4), 4); g.setAttribute('position', p); g.setAttribute('aR', p); g.setAttribute('aF', new THREE.BufferAttribute(rd.subarray(k * nv * 4, (k + 1) * nv * 4), 4)); g.setIndex(ri); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, man.waterY, 0), 160); this.add(k, g, this.waterMat, 'river', 3); }
    const by = man.chunks && Array.from({ length: man.chunks }, () => []);
    for (const [a, b, c, e, l] of man.paddies) { const m = ((((a + b) / 2 - man.s0) % this.P) + this.P) % this.P, k = Math.min(man.chunks - 1, Math.floor(m / man.chunk)), off = m - (a + b) / 2 + man.s0 - this.chunks[k].userData.s; by[k].push([a + off + 0.1, b + off - 0.1, c + 0.1, e - 0.1, l + 0.07]); }
    by.forEach((q, k) => { if (!q.length) return; const p = []; for (const [a, b, c, e, l] of q) p.push(a, l, c, a, l, e, b, l, e, a, l, c, b, l, e, b, l, c); const x = new THREE.BufferGeometry(); x.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); this.pads.push(this.add(k, x, this.padMat, 'paddy-water', 3)); });
  }

  // ---------- 木(遠くは板に貼った絵) ----------
  makeTrees(arr, tex) {
    const { man } = this, n = man.species.length, cells = Array.from({ length: n }, () => new THREE.Vector4()), c1 = Array.from({ length: n }, () => new THREE.Color()), c2 = Array.from({ length: n }, () => new THREE.Color());
    this.TU = { uCell: { value: cells }, uC1: { value: c1 }, uC2: { value: c2 }, uBark: { value: new THREE.Color(this.cfg.bark) }, tA: { value: tex.trees }, tN: { value: tex.treesN }, uNear: this.uNear, uShift: this.uShift, uHas: { value: new Array(n).fill(1) }, uEverSnow: { value: 0 } };
    const T = this.treeP = arr('tree_p'), I = this.treeI = arr('tree_i'), st = this.treeStart = man.arrays.tree_p.start;
    const mat = this.mat(lambert(this.U, { key: 'tree', alphaToCoverage: true, side: THREE.DoubleSide, uniforms: this.TU,
      vPars: `attribute vec4 iP; attribute vec4 iI;  uniform vec4 uCell[${n}]; uniform vec3 uC1[${n}]; uniform vec3 uC2[${n}]; uniform vec4 uNear; uniform float uShift, uHas[${n}]; varying vec2 vUv2; varying vec3 vLeaf; varying vec4 vLt; varying vec3 vR, vU, vF; varying float vFlip, vFade; ${FADE}`,
      vProject: /* glsl */`
        int sp = int(iI.x * 255.0 + 0.5); float rnd = iI.y; vec4 cl = uCell[sp]; vec3 w = (modelMatrix * vec4(iP.xyz, 1.0)).xyz;
        vec3 tc = cameraPosition - w; vFade = nearFade(w); vFade = max(vFade, 1.0 - uHas[sp]); vec3 fw = normalize(vec3(tc.x, 0.0, tc.z)); vec3 rt = vec3(fw.z, 0.0, -fw.x); vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cu, 0.25)); vFlip = fract(rnd * 7.0) > 0.5 ? 1.0 : -1.0;
        float h = iP.w * step(0.001, vFade), wd = h * cl.z * (0.88 + 0.3 * fract(rnd * 13.0)); w += rt * position.x * wd + up * position.y * h * cl.w;
        vUv2 = vec2((cl.x + 0.5 + position.x * vFlip * 0.985) / 8.0, (cl.y + 1.0 - position.y * 0.985) / 2.0);
        vLeaf = mix(uC1[sp], uC2[sp], smoothstep(0.15, 0.85, fract(rnd * 5.0))) * (0.80 + 0.4 * fract(rnd * 3.0)); float e = floor(iI.w * 255.0 / 16.0 + 0.01); vLt = vec4(iI.z, mod(iI.w * 255.0 + 0.5, 16.0) > 8.0 ? 1.0 : 0.0, e > 7.5 ? 1.0 : 0.0, position.y);
        vR = (viewMatrix * vec4(rt, 0.0)).xyz; vU = (viewMatrix * vec4(up, 0.0)).xyz; vF = (viewMatrix * vec4(fw, 0.0)).xyz;
        vec4 mvPosition = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mvPosition;`,
      fPars: ALPHA + 'uniform sampler2D tA, tN; uniform vec3 uBark; uniform float uEverSnow; varying vec2 vUv2; varying vec3 vLeaf; varying vec4 vLt; varying vec3 vR, vU, vF; varying float vFlip, vFade;' + DITHER,
      fNormal: `vec3 tn = texture2D(tN, vUv2).rgb * 2.0 - 1.0; normal = normalize(vR * tn.x * vFlip + vU * (tn.y + 0.12) + vF * max(tn.z, 0.1));`,
      fColor: /* glsl */`
        if (vFade < 0.999 && dither() > vFade) discard;
        vec4 t = texture2D(tA, vUv2, -0.6); float a = cover(t.a, vUv2, vec2(textureSize(tA, 0))); if (a < 0.02) discard; diffuseColor.a = a;
        t.r = crisp(t.r, 0.21, 2.0) * 1.08; float lf = smoothstep(0.25, 0.75, t.g); vec3 c = mix(uBark, vLeaf, lf) * t.r * 1.75;
        vec3 wn = inverseTransformDirection(normal, viewMatrix); c = mix(c, SNOW * (0.45 + 0.7 * t.r), uEverSnow * mix(0.35, 1.0, lf) * smoothstep(-0.05, 0.75, wn.y + (t.r - 0.5) * 0.7));
        diffuseColor.rgb = c; float y = vLt.w; aoF = mix(0.35 + 0.65 * vLt.x, 1.0, y * 0.45) * (0.45 + 0.55 * y); shF = mix(mix(0.18, 1.0, vLt.y), mix(0.12, 1.0, vLt.z), uEve); shF = mix(shF, 1.0, smoothstep(0.62, 1.0, y) * 0.75) * mix(0.55, 1.0, smoothstep(0.1, 0.7, y));
        backF = c * lf * (pow(max(0.0, dot(normalize(-vViewPosition), uSunV) * 0.5 + 0.5), 3.0) * 0.55 + 0.10);` }));
    mat.name = 'tree'; this.treeMat = mat;
    const q = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), pa = new THREE.BufferAttribute(q, 3), na = new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3), ix = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
    this.quad = { pa, na, ix };
    for (let k = 0; k < man.chunks; k++) this.inst(k, { iP: [T, 4], iI: [I, 4, true] }, st, mat, 'trees', 1);
  }
  inst(k, attrs, st, mat, name, order, base = this.quad) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', base.pa); g.setAttribute('normal', base.na); g.setIndex(base.ix);
    for (const [n, [a, w, norm]] of Object.entries(attrs)) g.setAttribute(n, new THREE.InstancedBufferAttribute(a.subarray(st[k] * w, st[k + 1] * w), w, !!norm));
    g.instanceCount = st[k + 1] - st[k]; g.userData.full = g.instanceCount; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), 250);
    const m = this.add(k, g, mat, name, order); m.visible = g.instanceCount > 0; return m;
  }

  // ---------- 草・すすき・稲 ----------
  // あとから読む物を足す。足したら季節と画質を合わせ直す
  addNear() { const { arr, tex } = this.data; this.makeCards(arr, tex); this.makeNear(arr, tex); if (this.season) this.setSeason(this.season.name); if (this.detail) this.setDetail(this.detail); }
  cardUniforms() {
    this.CU = { cA: { value: new THREE.Color() }, cB: { value: new THREE.Color() }, cEar: { value: new THREE.Color() }, cSus: { value: new THREE.Color() }, uSus: { value: 0 }, uFar: { value: 80 } };
    this.RU = { cA: { value: new THREE.Color() }, cB: { value: new THREE.Color() }, cEar: { value: new THREE.Color() }, uRow: { value: 4 }, uH: { value: 0.7 }, uCross: { value: 1 } };
  }
  makeCards(arr, tex) {
    const { man } = this, card = { uCards: { value: tex.cards }, uLight: this.G.uLight, uTile: this.G.uTile, uDist: this.uDist };
    const F = (tall) => /* glsl */`
        vec4 t = texture2D(uCards, vUv2, -0.5); float a = cover(t.a, vUv2, vec2(1024.0)); if (a < 0.02) discard; diffuseColor.a = a; vec3 L = texture2D(uLight, vTu).rgb; aoF = (0.3 + 0.7 * L.r) * (0.45 + 0.55 * vY); shF = mix(L.g, L.b, uEve) * (0.6 + 0.4 * vY);
        diffuseColor.rgb = mix(vCol, cEar, smoothstep(0.3, 0.7, t.g)) * (0.16 + 0.90 * t.r); diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, uSnow * smoothstep(0.35, 0.95, vY) * ${tall}); backF = diffuseColor.rgb * 0.22;`;
    const common = { alphaToCoverage: true, side: THREE.DoubleSide, fPars: ALPHA + 'uniform sampler2D uCards, uLight; uniform vec3 cEar; varying vec2 vUv2, vTu; varying vec3 vCol; varying float vY;', fNormal: 'normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * 1.4 + vec3(0.0, 0.0, 0.55));' };
    const tail = 'vTu = vec2((w.x + uDist - uTile.x) / uTile.y, (w.z + uTile.z) / (2.0 * uTile.z)); vY = position.y; vec4 mvPosition = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * mvPosition;';
    const grass = this.mat(lambert(this.U, { ...common, key: 'grass', uniforms: { ...card, ...this.CU }, fColor: F('0.75'),
      vPars: 'attribute vec4 iP; attribute float iK; uniform float uTime, uDist, uFar, uSus, uSnow; uniform vec4 uTile; uniform vec3 cA, cB, cSus; varying vec2 vUv2, vTu; varying vec3 vCol; varying float vY;',
      vProject: `vec4 iq = iP * 0.01; vec3 w = (modelMatrix * vec4(iq.xyz, 1.0)).xyz; float kk = iK * 255.0 / 127.0, tall = step(1.0, kk), r = fract(kk), dn = length(w - cameraPosition); float k = 1.0 - smoothstep(uFar * (0.55 + 0.35 * r) * (1.0 + tall), uFar * (0.75 + 0.35 * r) * (1.0 + tall), dn); float h = iq.w * k * mix(1.0, mix(step(0.80, r) * 0.7, 0.9, tall), uSnow), an = r * 43.0 + position.z * 1.5708; vec2 dir = vec2(cos(an), sin(an)); float wd = h * 1.9 * mix(1.0, 0.85, tall);
        w.xz += dir * position.x * wd; w.y += position.y * h; w.xz += vec2(0.09, 0.05) * position.y * position.y * h * sin(uTime * 1.7 + (w.x + uDist) * 0.35 + w.z * 0.5 + r * 2.0); float row = tall > 0.5 ? (uSus > 0.5 ? 2.0 : 1.0) : (r > 0.5 ? 1.0 : 0.0); float c = floor(fract(r * 17.0) * 4.0); vUv2 = vec2((c + 0.5 + position.x * 0.98) / 4.0, (row + 0.985 - position.y * 0.965) / 8.0); vCol = mix(mix(cA, cB, fract(r * 7.0)), cSus, tall) * (0.8 + 0.4 * fract(r * 11.0)); ` + tail }));
    const rice = this.mat(lambert(this.U, { ...common, key: 'rice', uniforms: { ...card, ...this.RU }, fColor: F('0.9'),
      vPars: 'attribute vec4 iP; uniform float uTime, uDist, uRow, uH, uCross; uniform vec4 uTile; uniform vec3 cA, cB; varying vec2 vUv2, vTu; varying vec3 vCol; varying float vY;',
      vProject: `vec4 iq = iP * 0.01; vec3 w = (modelMatrix * vec4(iq.xyz, 1.0)).xyz; float al = step(0.95, iq.w), r = (iq.w - al) / 0.9; vec2 dir = mix(vec2(1.0, 0.0), vec2(0.0, 1.0), al); w.xz += dir * position.x * 7.6; w.y += position.y * uH * (al > 0.5 ? uCross : 1.0); w.xz += vec2(0.05, 0.035) * position.y * sin(uTime * 1.5 + (w.x + uDist) * 0.22 + w.z * 0.3); vUv2 = vec2(position.x * 1.9 + fract((iq.x + iq.z) * 3.77), (uRow + 0.985 - position.y * 0.965) / 8.0); vCol = mix(cA, cB, r); ` + tail }));
    grass.name = 'grass'; rice.name = 'rice';
    const c2 = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, -0.5, 0, 1, 0.5, 0, 1, 0.5, 1, 1, -0.5, 1, 1]), up = new Float32Array(24); for (let i = 1; i < 24; i += 3) up[i] = 1;
    const cross = { pa: new THREE.BufferAttribute(c2, 3), na: new THREE.BufferAttribute(up, 3), ix: new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]), 1) };
    const gp = arr('grass_p'), gk = arr('grass_k'), rp = arr('rice_p'); this.grass = []; this.rice = [];
    for (let k = 0; k < man.chunks; k++) { this.grass.push(this.inst(k, { iP: [gp, 4], iK: [gk, 1, true] }, man.arrays.grass_p.start, grass, 'grass', 1, cross)); this.rice.push(this.inst(k, { iP: [rp, 4] }, man.arrays.rice_p.start, rice, 'rice', 1)); }
  }

  // ---------- 近くの木(立体) ----------
  makeNear(arr, tex) {
    this.near = this.man.species.map((sp, i) => {
      const g = this.geo(new THREE.BufferGeometry()), w = this.man.arrays[`near_${sp}_i`].wood; g.setAttribute('position', new THREE.BufferAttribute(arr(`near_${sp}_p`), 3)); g.setAttribute('normal', new THREE.BufferAttribute(arr(`near_${sp}_n`), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(arr(`near_${sp}_u`), 2)); g.setAttribute('aQ', new THREE.BufferAttribute(arr(`near_${sp}_q`), 1)); g.setIndex(new THREE.BufferAttribute(arr(`near_${sp}_i`), 1));
      const m = new THREE.InstancedMesh(g, null, this.cfg.nearMax); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.name = 'near-' + sp; m.renderOrder = 1; this.nearGroup.add(m); return m;
    });
    const mat = this.mat(lambert(this.U, { key: 'near', alphaToCoverage: true, side: THREE.DoubleSide, uniforms: { tS: { value: tex.spray }, uBark: this.TU.uBark, uEverSnow: this.TU.uEverSnow, uDist: this.uDist, uLight: this.G.uLight, uTile: this.G.uTile, uNear: this.uNear, uShift: this.uShift },
      vPars: 'attribute float aQ; uniform vec4 uNear; uniform float uShift; varying float vFade; ' + FADE + 'uniform float uTime, uDist; uniform vec4 uTile; varying vec2 vUv2, vTu; varying float vQ, vY; varying vec3 vN2;',
      vBegin: 'vQ = aQ; vY = position.y; vUv2 = uv; { vec4 b = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vFade = nearFade(b.xyz); vTu = vec2((b.x + uDist - uTile.x) / uTile.y, (b.z + uTile.z) / (2.0 * uTile.z)); transformed.xz += vec2(0.006, 0.004) * position.y * sin(uTime * 1.3 + b.z + position.y * 7.0) * step(0.01, aQ); } vN2 = normalize(normalMatrix * mat3(instanceMatrix) * normal);',
      fPars: ALPHA + 'uniform sampler2D tS, uLight; uniform vec3 uBark; uniform float uEverSnow; varying vec2 vUv2, vTu; varying float vQ, vY, vFade; varying vec3 vN2;' + DITHER,
      fNormal: 'if (vQ > 0.01) normal = normalize(vN2);',
      fColor: /* glsl */`
        if (vFade > 0.001 && dither() <= vFade) discard;
        vec3 wn = inverseTransformDirection(normal, viewMatrix); float y = clamp(vY, 0.0, 1.0), sn; vec3 leaf = vColor; vec3 c;
        if (vQ > 0.01) { vec2 u = vec2(vUv2.x, 1.0 - vUv2.y); vec4 t = texture2D(tS, u, -0.5); float a = cover(t.a, u, vec2(1536.0, 256.0)); if (a < 0.02) discard; diffuseColor.a = a; t.r = crisp(t.r, 0.27, 1.4); c = mix(uBark, leaf, smoothstep(0.2, 0.7, t.g)) * t.r * 1.75 * (0.35 + 0.65 * (vQ - 0.5) * 2.0); sn = smoothstep(0.0, 0.8, wn.y + (t.r - 0.5) * 0.6); backF = c * (pow(max(0.0, dot(normalize(-vViewPosition), uSunV) * 0.5 + 0.5), 3.0) * 0.6 + 0.10); }
        else { diffuseColor.a = 1.0; c = uBark * (0.75 + 0.45 * fract(sin(floor(vUv2.x * 22.0) * 12.9) * 4375.5)); sn = smoothstep(0.3, 0.9, wn.y); }
        diffuseColor.rgb = mix(c, SNOW, uEverSnow * sn); vec3 L = texture2D(uLight, vTu).rgb; aoF = 0.40 + 0.60 * y; shF = 0.35 + 0.65 * y;` }));
    mat.name = 'near'; for (const m of this.near) m.material = mat;
  }
  // カメラから dist m 以内の木は立体、それより遠い木は絵の板(数フレームおきに振り分け直す)
  updateLod(cam, dist) {
    if (!this.near.length) { this.lodDirty = false; return; }   // 立体の木がまだ届いていないときは、全部を絵の板で出す
    this.lodDirty = false; this.lodDist = this.dist; this.uShift.value = 0; this.nearGroup.position.x = 0; const R = dist + 3;   // 次の振り分けまでに近づく木も先に用意する
    const c = [0, 0, 0, 0, 0, 0, 0, 0, 0], M = this._m ??= new THREE.Matrix4(), q = this._q ??= new THREE.Quaternion(), Y = this._y ??= new THREE.Vector3(0, 1, 0), S = this._s ??= new THREE.Vector3(), O = this._o ??= new THREE.Vector3(), col = this._c ??= new THREE.Color();
    if (dist > 0) for (let k = 0; k < this.chunks.length; k++) {
      const cx = this.chunks[k].position.x; if (Math.abs(cx - cam.x) > this.man.chunk / 2 + R) continue;
      for (let i = this.treeStart[k]; i < this.treeStart[k + 1]; i++) {
        const T = this.treeP, x = T[i * 4] + cx, y = T[i * 4 + 1], z = T[i * 4 + 2]; if ((x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2 >= R * R) continue;
        const sp = this.treeI[i * 4], m = this.near[sp], r = this.treeI[i * 4 + 1] / 255; if (c[sp] >= this.cfg.nearMax || this.bareNow[sp]) { continue; }
        const h = T[i * 4 + 3]; M.compose(O.set(x, y, z), q.setFromAxisAngle(Y, r * 40), S.set(h, h, h)); m.setMatrixAt(c[sp], M);
        const f = (v) => v - Math.floor(v), e = f(r * 5), t = Math.min(1, Math.max(0, (e - 0.15) / 0.7)); col.copy(this.TU.uC1.value[sp]).lerp(this.TU.uC2.value[sp], t * t * (3 - 2 * t)).multiplyScalar(0.8 + 0.4 * f(r * 3)); m.setColorAt(c[sp], col); c[sp]++;
      }
    }
    this.near.forEach((m, i) => { m.count = c[i]; m.visible = c[i] > 0; if (c[i]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } });
    this.uNear.value.set(cam.x, cam.y, cam.z, dist > 0 ? dist : 0);
  }

  // ---------- 奥の山 ----------
  makeFar(arr) {
    const p = arr('far_p'), n = arr('far_n'), a = arr('far_a'), [na, nr] = this.man.arrays.far_p.shape, P = new THREE.BufferAttribute(p, 4), N = new THREE.BufferAttribute(n, 4, true), A8 = new THREE.BufferAttribute(a, 1, true), parts = 24, per = na / parts;
    const mat = this.mat(lambert(this.U, { key: 'far', side: THREE.DoubleSide, uniforms: this.G, vPars: 'attribute float aA; varying float vA; varying vec3 vW;', vBegin: 'vA = aA; transformed *= 0.1; vW = transformed;',
      fPars: 'varying float vA; varying vec3 vW; uniform sampler2D uCanopy, uDetail; uniform vec3 cForest, cForest2, cCedar, cGrass2; uniform vec2 uPeak;',
      fNormal: 'normal = normalize(vNormal);',
      fColor: /* glsl */`
        vec3 wn = inverseTransformDirection(normal, viewMatrix); // 急な斜面では横からの向きで貼る(真上から貼ると、樹冠が縦に伸びてうろこのように見える)
        vec2 sd = abs(wn.x) > abs(wn.z) ? vW.zy : vW.xy; float fl = smoothstep(0.62, 0.86, wn.y);
        vec3 c1 = mix(texture2D(uCanopy, sd / 110.0, -0.9).rgb, texture2D(uCanopy, vW.xz / 110.0, -0.9).rgb, fl), c2 = mix(texture2D(uCanopy, sd / 290.0 + 0.3, -0.7).rgb, texture2D(uCanopy, vW.xz / 290.0 + 0.3, -0.7).rgb, fl); float m = texture2D(uDetail, vW.xz / 900.0).b, m2 = texture2D(uDetail, vW.zx / 340.0).b;
        float ced = smoothstep(0.50, 0.56, m * 0.6 + m2 * 0.4 + (c1.g - 0.5) * 0.05) * smoothstep(420.0, 220.0, vW.y); vec3 br = mix(cForest, cForest2, smoothstep(0.25, 0.8, c1.g * 0.7 + m2 * 0.3));
        vec3 c = mix(br, cCedar * (0.85 + 0.3 * c1.g), ced); float hi = smoothstep(360.0, 560.0, vW.y + m2 * 120.0); c = mix(c, cGrass2 * 0.8, hi * 0.6); float tx = mix(c1.r, c2.r, 0.35); c *= mix(0.14 + 1.35 * smoothstep(0.12, 0.80, tx), 0.8, max(hi, uSnow) * 0.5);
        float pk = smoothstep(uPeak.x, uPeak.y, vW.y + (m2 - 0.5) * 160.0 + (wn.y - 0.8) * 120.0); float sn = max(uSnow * mix(0.52, 0.24, ced) * (0.6 + 0.4 * c1.b), uSnow * smoothstep(170.0, 420.0, vW.y) * 0.62); sn = max(sn, pk * (0.55 + 0.45 * smoothstep(0.55, 0.85, wn.y))); c = mix(c, SNOW, sn);
        diffuseColor.rgb = c; aoF = vA; shF = 0.35 + 0.65 * vA;` }));
    mat.name = 'far';
    for (let s = 0; s < parts; s++) {   // 向きごとに 24 に分け、画面の外の山は描かない
      const idx = [], box = new THREE.Box3(), v = new THREE.Vector3(); for (let i = s * per; i < (s + 1) * per; i++) for (let j = 0; j < nr - 1; j++) { const A = i * nr + j, B = ((i + 1) % na) * nr + j; idx.push(A, B, B + 1, A, B + 1, A + 1); box.expandByPoint(v.set(p[A * 4], p[A * 4 + 1], p[A * 4 + 2]).multiplyScalar(0.1)); box.expandByPoint(v.set(p[B * 4 + 4], p[B * 4 + 5], p[B * 4 + 6]).multiplyScalar(0.1)); }
      const g = this.geo(new THREE.BufferGeometry()); g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('aA', A8); g.setIndex(idx); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const o = new THREE.Mesh(g, mat); o.name = 'mountains'; o.renderOrder = 2; this.group.add(o);
    }
  }

  // ---------- 線路の道床: 鉄橋の上では消す ----------
  patchTrack(M) {
    const B = this.man.bridges; M.ballast.onBeforeCompile = (s) => {
      s.uniforms.uDist = this.uDist; s.vertexShader = 'varying float vSx; uniform float uDist;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSx = (modelMatrix * vec4(position, 1.0)).x + uDist;');
      s.fragmentShader = 'varying float vSx;\n' + s.fragmentShader.replace('#include <map_fragment>', `{ float s = mod(vSx - ${this.man.s0.toFixed(1)}, ${this.P.toFixed(1)}) + ${this.man.s0.toFixed(1)}; if (${B.map(([a, b]) => `(s > ${a.toFixed(1)} && s < ${b.toFixed(1)})`).join(' || ')}) discard; }\n#include <map_fragment>`);
    }; M.ballast.customProgramCacheKey = () => 'ballast-bridge'; M.ballast.needsUpdate = true;
  }

  // ---------- 切り替え ----------
  setSeason(name) {
    const s = this.seasons[name]; s.name = name; const { man, G, CU, RU, TU } = this; this.season = s; const C = (u, h) => u.value.set(h);
    for (const k of ['cGrass', 'cGrass2', 'cPad', 'cPad2', 'cGravel', 'cForest', 'cForest2', 'cCedar', 'cRoad']) C(G[k], s.ground[k]);
    G.uPeak.value.set(...s.peakSnow); this.U.uSnow.value = s.snow; this.U.uBare.value = s.bare ? 1 : 0; TU.uEverSnow.value = s.treeSnow; TU.uBark.value.set(s.bark ?? this.cfg.bark);
    this.bareNow = man.species.map((sp) => s.bare && !!man.cells[sp + '_bare']);
    man.species.forEach((sp, i) => { const c = man.cells[this.bareNow[i] ? sp + '_bare' : sp]; TU.uCell.value[i].set(c.cell[0], c.cell[1], c.w, c.h); const l = s.leaf[sp.replace('2', '')] ?? s.leaf.konara; TU.uC1.value[i].set(l[0]); TU.uC2.value[i].set(l[1]); TU.uHas.value[i] = this.bareNow[i] ? 0 : 1; });
    C(CU.cA, s.grass[0]); C(CU.cB, s.grass[1]); C(CU.cSus, s.grass[2]); C(CU.cEar, s.grass[3]); CU.uSus.value = s.susuki ? 1 : 0;
    C(RU.cA, s.rice.a); C(RU.cB, s.rice.b); C(RU.cEar, s.rice.ear); C(this.riceTop, s.rice.topColor ?? s.rice.a); RU.uRow.value = s.rice.row; RU.uH.value = s.rice.h; RU.uCross.value = s.rice.cross; for (const p of this.pads) { p.visible = s.rice.water || s.rice.top > 0; p.material = s.rice.water ? this.padMat : this.topMat; p.position.y = s.rice.water ? 0 : s.rice.top; p.renderOrder = s.rice.water ? 3 : 0; }
    this.lodDirty = true; this.tone();
  }
  // 時間帯: 空の色と日差しを、まわりの光・水の映り込みに渡す
  setTime(p, sunDir) {
    this.time = p; const U = this.U, top = new THREE.Color(p.top), hor = new THREE.Color(p.horizon), g = new THREE.Color(p.ground);
    U.uSky.value.copy(hor).lerp(top, 0.30); { const c = U.uSky.value; if (p.valley.skyColor) c.set(p.valley.skyColor); const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(new THREE.Color(l, l, l), p.valley.skyColor ? 0 : 0.45).multiplyScalar(p.valley.sky); }   // 雲の白さを混ぜる
    U.uGnd.value.copy(g).multiplyScalar(p.valley.bounce); U.uEve.value = p.valley.bake; this.uNight.value = p.valley.windows; U.uDesat.value = p.valley.desat ?? 0;
    U.uSunC.value.set(p.sunColor).multiplyScalar(p.sunIntensity / Math.PI); this.W.uTop.value.copy(top); this.W.uHor.value.copy(hor); this.W.uSunW.value.copy(sunDir).normalize(); this.sunW = this.W.uSunW.value; this.wireMat.opacity = p.valley.wire; this.tone();
  }
  tone() { if (!this.time || !this.season) return; const h = this.W.uHill.value; h.set(this.season.ground.cForest).lerp(this.G.cCedar.value, 0.5).lerp(new THREE.Color('#c8d2de'), this.season.snow * 0.3); const L = this.U.uSky.value.clone().multiplyScalar(0.55).add(this.U.uSunC.value.clone().multiplyScalar(0.40)); h.multiply(L); }

  setDetail(L) { this.detail = L; this.CU.uFar.value = L.grassFar; for (const m of this.grass) m.geometry.instanceCount = Math.floor(m.geometry.userData.full * L.grass); this.scroll(this.dist); this.lodDirty = true; }

  scroll(dist) {
    this.dist = dist; this.uDist.value = dist % this.P; const sh = dist - this.lodDist; this.uShift.value = sh; this.nearGroup.position.x = -sh; if (Math.abs(sh) > 1.5) this.lodDirty = true;   // 立体の木も毎コマ流す
    const P = this.P, D = this.detail ?? { grassFar: 80, rice: 260 };
    for (let k = 0; k < this.chunks.length; k++) {
      const g = this.chunks[k], x = ((((g.userData.s - dist + P / 2) % P) + P) % P) - P / 2; g.position.x = x; const a = Math.abs(x) - this.man.chunk / 2;
      if (!this.grass.length) continue;
      this.grass[k].visible = a < D.grassFar * 1.6 && D.grass !== 0; this.rice[k].visible = this.rice[k].geometry.userData.full > 0 && a < D.rice;
    }
  }
  // 画面での大きさに合わせて描く量を決める: 橋や家は大きい部品から順に並べてあり、1画素に満たない部品(鋲の板・細い手すりなど)は描かない
  fit(camera, height) {
    const px = height / (2 * Math.tan(camera.fov * Math.PI / 360)), info = this.man.arrays.stat_i, half = this.man.chunk / 2;
    for (let k = 0; k < this.chunks.length; k++) {
      const d = Math.max(0, Math.abs(this.chunks[k].position.x - camera.position.x) - half), m = this.stat[k];
      if (m) { const min = this.cfg.minPixels * d / px; let q = info.sizes.length - 1; while (q > 0 && info.sizes[q - 1] <= min) q--; m.geometry.setDrawRange(0, info.lod[k][q]); m.visible = info.lod[k][q] > 0; }
      const g = this.ground[k], ib = this.groundIndex[d < this.cfg.groundStep[0] ? 0 : d < this.cfg.groundStep[1] ? 1 : 2]; if (g.geometry.index !== ib) g.geometry.setIndex(ib);
    }
  }
  tick(t, camera, height) { if (height) this.fit(camera, height); this.U.uTime.value = t; if (this.sunW) this.U.uSunV.value.copy(this.sunW).transformDirection(camera.matrixWorldInverse); }
  triangles() { let n = 0; this.group.traverse((o) => { if (o.isMesh && o.visible) { const g = o.geometry, c = (g.index ? g.index.count : g.attributes.position.count) / 3; n += c * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1); } }); return Math.round(n); }
  dispose() { for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); for (const m of this.near) m.dispose(); for (const t of Object.values(this.data.tex)) t.dispose(); }
}
