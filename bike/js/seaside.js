// 海の景色: 海の色と波、小島と灯台、ヨットと船、カモメ。値は data/bike.json の island.coast
import * as THREE from 'three';
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rng = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

// 小島の高さ(水面下までなだらかに続く)
export function isletAt(I, x, z) {
  const dx = x - I.x, dz = z - I.z, a = Math.atan2(dz, dx), R = I.r * (1 + .16 * Math.sin(3 * a + I.p) + .09 * Math.sin(7 * a + I.p * 2)), q = Math.hypot(dx, dz) / R;
  return q < 1 ? I.h * (1 - q ** 2.6) * (1 + .22 * Math.sin(x * .31 + I.p) * Math.sin(z * .27)) : -(q - 1) * I.r * .28;
}

// 岸までの距離と水底の高さを1枚の絵にする。浅瀬の色と打ち寄せる泡はここから決まる
export function coastMap(cfg, heightAt, islets) {
  const n = cfg.map, span = cfg.span, step = span / n, H = new Float32Array(n * n), D = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5) * step - span / 2, z = (j + .5) * step - span / 2, k = j * n + i; H[k] = heightAt(x, z); for (const I of islets) H[k] = Math.max(H[k], isletAt(I, x, z)); D[k] = H[k] > -.4 ? 0 : 1e6; }
  const pass = (a, b, d, q) => { const v = D[b] + q * step; if (v < D[a]) D[a] = v; };
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; pass(k, k - 1, 0, 1); pass(k, k - n, 0, 1); pass(k, k - n - 1, 0, 1.414); pass(k, k - n + 1, 0, 1.414); }
  for (let j = n - 2; j > 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; pass(k, k + 1, 0, 1); pass(k, k + n, 0, 1); pass(k, k + n + 1, 0, 1.414); pass(k, k + n - 1, 0, 1.414); }
  for (let k = 0; k < n * n; k++) { out[k * 4] = clamp((H[k] + 4) / 8) * 255; out[k * 4 + 1] = clamp(D[k] / cfg.shelf) * 255; out[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(out, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
}

// box = 岸の絵の [左, 奥, 幅, 奥行き]。tone が真なら、絵の青に入れた海底の明暗(0=藻場、1=砂)で色を決める
export function seaMaterial(map, span, shelf, box = [-span / 2, -span / 2, span, span], tone = false) {
  const c = () => ({ value: new THREE.Color() });
  return new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, deep: c(), mid: c(), shallow: c(), sand: c(), skyA: c(), skyB: c(), sunC: c(), fogC: c(), sunD: { value: new THREE.Vector3(0, 1, 0) }, light: { value: 1 }, haze: { value: .7 }, shore: { value: map }, span: { value: span }, shelf: { value: shelf }, box: { value: new THREE.Vector4(...box) }, reef: c() }, defines: tone ? { TONE: '' } : {},
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform float t, light, span, shelf, haze; uniform vec4 box; uniform vec3 reef, deep, mid, shallow, sand, skyA, skyB, sunC, sunD, fogC; uniform sampler2D shore; varying vec3 w;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.2))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 e = cameraPosition - w; float dist = length(e); e /= dist; vec2 p = w.xz; float up = max(e.y, .02);
        vec2 uvs = (p - box.xy) / box.zw, edge = abs(uvs - .5); vec4 m = texture2D(shore, uvs); float inside = smoothstep(.5, .47, max(edge.x, edge.y)); float land = mix(-4., m.r * 8. - 4., inside), off = mix(1., m.g, inside);
        float wob = n(p * .035) - .5, near = off + wob * .10;                              // 0 = 岸、1 = 沖
        // うねり: 向きと長さの違う波を重ねる。遠くで細かい波がちらつかないように、画素より小さい波は消す
        vec2 q = p + 5. * vec2(n(p * .021 + t * .02), n(p * .021 + 37. - t * .02)), g = vec2(0.); float crest = 0., a = .070, k = .105, ang = .55, px = dist * dist * .0011 / (dist * up + 1.);
        for (int i = 0; i < 9; i++) { vec2 d = vec2(cos(ang), sin(ang)); float ph = dot(q, d) * k + t * sqrt(9.8 * k) * .55, s = exp(sin(ph) - 1.), fade = 1. / (1. + pow(px * k * 1.5, 2.) ); g += d * s * cos(ph) * a * fade; crest += s * a * fade; q += d * s * cos(ph) * .22 / k * a; a *= .93; k *= 1.52; ang += 2.4 + float(i) * .37; }
        float calm = mix(.45, 1., smoothstep(0., .5, near)); g *= calm * (.75 + .5 * n(p * .012 + 9.)); vec3 N = normalize(vec3(-g.x, 1., -g.y));
        float f = .02 + .98 * pow(1. - max(dot(N, e), 0.), 5.); vec3 r = reflect(-e, N); r.y = abs(r.y); vec3 sky = mix(skyB, skyA, pow(clamp(r.y, 0., 1.), .45));
        // 水の色: 砂が透ける浅瀬 → 明るい青緑 → 深い青。沖にも潮目のむらを付ける
        vec3 c = mix(shallow, mid, smoothstep(.10, .52, near)); c = mix(c, deep, smoothstep(.42, 1.0, near + (n(p * .009 + 3.) - .5) * .30));
        #ifdef TONE
        float tone = mix(.36, m.b, inside), sandy = smoothstep(.10, .62, tone + (n(p * .05) - .5) * .06), bright = smoothstep(.52, 1.05, tone);
        c = mix(reef, mix(deep, mid, .35 + .65 * smoothstep(.2, .6, tone)), sandy); c = mix(c, shallow, bright * .85); c = mix(c, mix(mid, shallow, .55), (1. - smoothstep(.0, .45, off)) * sandy * .6);
        #else
        float reef_ = smoothstep(.56, .74, n(p * .045 + 20.) * .65 + n(p * .16) * .35) * smoothstep(.05, .2, near) * (1. - smoothstep(.45, .8, near)); c = mix(c, deep * .8 + mid * .25, reef_ * .55);
        #endif
        c = mix(c, sand, smoothstep(-1.7, -.1, land) * .62); float net = abs(n(p * .8 + t * .25) - n(p * .8 + 13. - t * .22)); c += shallow * smoothstep(.10, .0, net) * .30 * (1. - smoothstep(.06, .32, near)) / (1. + dist * .02);
        c *= light * (.90 + .2 * n(p * .006 + t * .01)); c += mid * light * max(crest - .16, 0.) * .9;            // 波の頭は光が透けて明るい
        
        #ifdef TONE
        c = mix(c, sky, min(f, .42) * .8);
        #else
        c = mix(c, sky, min(f, .50) * mix(.7, 1., smoothstep(.2, .7, near)));
        #endif
       
        float s0 = max(dot(r, sunD), 0.); vec3 half_ = normalize(e + sunD); float path = pow(max(dot(normalize(vec3(half_.x * .55, half_.y, half_.z * .55)), vec3(0., 1., 0.)), 0.), 40.);
        float twinkle = step(.955, h(floor(p * 2.2) + floor(t * 3. + h(floor(p * 2.2)) * 7.))) * smoothstep(30., 90., dist) * (1. - smoothstep(500., 1100., dist)); c += sunC * (pow(s0, 420.) * 7. + pow(s0, 60.) * .35 + path * (.07 + twinkle * 1.6));
        // 打ち寄せる波: 岸へ向かう筋と、行き来する波打ち際。泡は編み目状に切れる
        float lace = n(p * 1.1 + vec2(t * .12, 0.)) * .6 + n(p * 2.9 - t * .1) * .4, roll = off * shelf + wob * 9., line = fract(roll * .085 + t * .075), breaker = smoothstep(.0, .05, line) * (1. - smoothstep(.05, .34, line)) * (1. - smoothstep(9., 30., roll)) * step(land, -.02);
        
        #ifdef TONE
        breaker *= smoothstep(.45, .62, n(p * .011 + 5.)) * (1. - smoothstep(4., 16., roll));      // 内海で波は小さい。所々だけ崩れる
        #endif
        float foam = breaker * smoothstep(.36, .62, lace + breaker * .22); float tide = .28 * sin(t * .55 + n(p * .05) * 6.); foam = max(foam, smoothstep(-.75, -.1, land + tide * .8 + (lace - .5) * .7)); foam = max(foam, smoothstep(.30, .44, crest * calm) * smoothstep(.62, .8, lace) * smoothstep(.5, .9, near) * .55 / (1. + dist * .006));
        c = mix(c, vec3(.93, .96, .97) * (light * light * .85 + .13), clamp(foam, 0., 1.) * .88);
        
        #ifdef TONE
        c = mix(c, fogC, smoothstep(700., 5200., dist) * haze);
        #else
        c = mix(c, fogC, smoothstep(350., 1800., dist) * haze);
        #endif
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
}

export function buildSeaside({ parent, keep, coast, islets, route }) {
  const g = new THREE.Group(), r = rng(97); parent.add(g); const std = (o) => keep(new THREE.MeshStandardMaterial(o)), mesh = (geo, mat, to = g) => { const m = new THREE.Mesh(keep(geo), mat); to.add(m); return m; };
  const white = std({ color: '#f3f1ea', roughness: .6 }), dark = std({ color: '#2c3338', roughness: .6, metalness: .3 }), red = std({ color: '#c23b2c', roughness: .55 });

  // ---- 小島: 岩の上に緑 ----
  const rockC = new THREE.Color(coast.rock), greenC = new THREE.Color(coast.green), wetC = new THREE.Color(coast.wet), c = new THREE.Color(), land = std({ vertexColors: true, roughness: 1, flatShading: true });
  for (const I of islets) {
    const pos = [], col = [], idx = [], A = 40, R = 14; for (let j = 0; j <= R; j++) for (let i = 0; i < A; i++) { const a = i / A * TAU, q = j / R * 1.18, k = I.r * (1 + .16 * Math.sin(3 * a + I.p) + .09 * Math.sin(7 * a + I.p * 2)) * q, x = Math.cos(a) * k, z = Math.sin(a) * k, y = isletAt(I, I.x + x, I.z + z) + (j && j < R ? (r() - .5) * I.h * .13 : 0); pos.push(x, y, z); c.copy(rockC).lerp(greenC, clamp((y / I.h - .42 + (r() - .5) * .2) * 4)); if (y < .8) c.lerp(wetC, clamp((.8 - y) / 1)); c.multiplyScalar(.85 + r() * .3); col.push(c.r, c.g, c.b); }
    for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * A + i, b = j * A + (i + 1) % A; idx.push(a, b, a + A, b, b + A, a + A); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); q.setIndex(idx); q.computeVertexNormals(); mesh(q, land).position.set(I.x, 0, I.z);
  }

  // ---- 灯台: 日が落ちると光が回る ----
  const L = islets[0], tower = new THREE.Group(); tower.position.set(L.x, L.h * .9, L.z); g.add(tower); const lathe = (p) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 28);
  mesh(lathe([[2.5, -1], [2.45, .6], [2.1, .7], [1.55, 12.4], [1.6, 12.5]]), white, tower); mesh(lathe([[1.6, 12.4], [2.2, 12.8], [2.2, 13.05], [0, 13.05]]), dark, tower); mesh(lathe([[1.25, 15.1], [1.45, 15.2], [.7, 16.1], [.16, 16.35], [.1, 17.2], [0, 17.2]]), red, tower); mesh(new THREE.TorusGeometry(2.1, .05, 6, 32).rotateX(Math.PI / 2).translate(0, 13.9, 0), dark, tower);
  for (let i = 0; i < 12; i++) mesh(new THREE.CylinderGeometry(.03, .03, .9, 5).translate(Math.cos(i / 12 * TAU) * 2.1, 13.45, Math.sin(i / 12 * TAU) * 2.1), dark, tower);
  const glass = std({ color: '#cfe3ea', roughness: .15, emissive: '#ffe2a8', emissiveIntensity: 0 }); mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.1, 16).translate(0, 14.1, 0), glass, tower);
  const beamMat = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { on: { value: 0 } }, vertexShader: 'varying float k; varying float y; void main(){ k = position.x; y = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float on; varying float k; varying float y; void main(){ float s = 1. - abs(y * 2. - 1.); gl_FragColor = vec4(vec3(1., .88, .62) * on * s * s * pow(1. - clamp(abs(k) / 190., 0., 1.), 1.6) * .5, 1.); }' })), beam = new THREE.Group(); beam.position.y = 14.1; tower.add(beam);
  for (const s of [1, -1]) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([0, .5, 0, 0, -.5, 0, 190 * s, -10, 0, 190 * s, 10, 0], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 0, 0, 0, 1], 2)); q.setIndex([0, 1, 2, 0, 2, 3]); mesh(q, beamMat, beam); }

  // ---- ヨットと船 ----
  const sail = std({ color: '#fbfaf5', roughness: .8, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: .12 }), hullGeo = (len, w, h) => { const p = [], id = [], n = 14; for (let i = 0; i <= n; i++) { const u = i / n, k = w * Math.min(1, (1 - u) * 2.3) ** .6 * (u < .1 ? .85 : 1), z = (u - .45) * len, y = h * (1 + .25 * u * u); p.push(-k, y, z, -k * .55, -.25, z * .94, k * .55, -.25, z * .94, k, y, z); } for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + (j + 1) % 4; id.push(a, a + 4, b, b, a + 4, b + 4); } id.push(0, 1, 2, 0, 2, 3); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(id); q.computeVertexNormals(); return q; };
  const cloth = (pts, belly) => { const p = [], id = [], n = 8, [A, B, C] = pts.map((v) => new THREE.Vector3(...v)), q = new THREE.Vector3(); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const v = j / n, u = i / n; q.copy(A).lerp(B, u).lerp(C, v); p.push(q.x + belly * Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.1 + .1) * Math.PI) , q.y, q.z); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; id.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setIndex(id); o.computeVertexNormals(); return o; };
  const yH = hullGeo(9, 1.35, .8), yM = cloth([[0, 1.9, -3.5], [0, 1.8, .55], [0, 12, .5]], .7), yJ = cloth([[0, 1.5, .9], [0, 1.4, 4.4], [0, 10.4, .8]], .6), yP = new THREE.CylinderGeometry(.05, .07, 11.6, 6).translate(0, 6.6, .6), boats = [];
  const wakeMat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .32, depthWrite: false, vertexColors: true })), wakeGeo = (len, w) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-.5, .06, 0, .5, .06, 0, -w, .06, -len, w, .06, -len], 3)); q.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, .9, 1, 1, 1, .9, 1, 1, 1, 0, 1, 1, 1, 0], 4)); q.setIndex([0, 1, 2, 1, 3, 2]); return q; }, yW = wakeGeo(24, 3);
  coast.yachts.forEach(([a, out, v], i) => { const b = new THREE.Group(), s = [sail, sail, i % 3 === 1 ? red : sail]; g.add(b); const roll = new THREE.Group(); b.add(roll); mesh(yH, white, roll); mesh(yM, s[0], roll); mesh(yJ, s[2], roll); mesh(yP, dark, roll); mesh(yW, wakeMat, b); boats.push({ b, roll, a, out, v, heel: .17, p: i * 1.7 }); });
  { const b = new THREE.Group(), roll = new THREE.Group(), [a, out, v] = coast.ferry; g.add(b); b.add(roll); mesh(hullGeo(58, 7, 5), white, roll); const box = (w, h, d, x, y, z, m) => mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), m, roll); box(12.4, 3, 34, 0, 6.6, -5, white); box(12.5, 1, 33, 0, 6.9, -5, dark); box(10.5, 2.8, 24, 0, 9.4, -5, white); box(10.6, .9, 23, 0, 9.7, -5, dark); box(8, 2.4, 7, 0, 11.9, 2, white); box(3.2, 5, 4.4, 0, 12.6, -10, red); mesh(wakeGeo(150, 16), wakeMat, b); boats.push({ b, roll, a, out, v, heel: 0, p: 0 }); }
  const f = {}, sAt = (a) => { let best = 0, bd = 9; for (let i = 0; i < route.n; i += 4) { const p = route.P[i], d = Math.abs(Math.atan2(Math.sin(Math.atan2(p.z, p.x) - a), Math.cos(Math.atan2(p.z, p.x) - a))); if (d < bd) { bd = d; best = i * route.step; } } return best; };

  // ---- カモメ ----
  const N = coast.gulls.length * 5, wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .34, 0, 0, -.30, .52, .06, .10, .50, .06, -.16, 1.05, 0, -.18, -.52, .06, .10, -.50, .06, -.16, -1.05, 0, -.18, 0, .07, .1, 0, -.02, .42, 0, 0, -.44], 3)); wing.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, .9, .92, .94, .8, .83, .86, .12, .13, .15, .9, .92, .94, .8, .83, .86, .12, .13, .15, 1, 1, 1, .95, .7, .25, .9, .9, .9], 3)); wing.setIndex([0, 2, 1, 2, 3, 1, 2, 4, 3, 0, 1, 5, 5, 1, 6, 5, 6, 7, 0, 8, 1, 0, 9, 8, 1, 8, 10]);
  const flap = { value: 0 }, gm = keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); gm.onBeforeCompile = (q) => { q.uniforms.flap = flap; q.vertexShader = 'uniform float flap;\n' + q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].y * 3.1 + float(gl_InstanceID) * 2.3, go = smoothstep(-.2, .5, sin(flap * .33 + ph)); transformed.y += abs(position.x) * (.16 + .42 * go * sin(flap * 7. + ph));'); };
  const gulls = new THREE.InstancedMesh(keep(wing), gm, N); gulls.frustumCulled = false; g.add(gulls); keep(gulls); const birds = Array.from({ length: N }, (_, i) => { const [a, out] = coast.gulls[Math.floor(i / 5)], w = route.at(sAt(a), {}); return { x: w.x + w.tz * out, z: w.z - w.tx * out, y: w.y + 3 + r() * 7, r: 7 + r() * 13, v: (.32 + r() * .25) * (r() < .8 ? 1 : -1), p: r() * TAU }; });
  const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), one = new THREE.Vector3(.8, .8, .8);

  let time = 0; for (const o of boats) { route.at(sAt(o.a), f); const x = f.x + f.tz * o.out, z = f.z - f.tx * o.out; o.R = Math.hypot(x, z); o.a = Math.atan2(z, x); }
  return { group: g, setTime(t) { beamMat.uniforms.on.value = t.lamps; beam.visible = t.lamps > 0; glass.emissiveIntensity = t.lamps * 4; gm.color.set(t.sun.color).multiplyScalar(t.sea.light); sail.emissiveIntensity = .12 * t.sea.light; gulls.visible = t.stars < .5; wakeMat.opacity = .32 * t.sea.light; },
    update(dt) {
      time += dt; flap.value += dt; beam.rotation.y = time * .7;
      for (const o of boats) { const a = o.a + time * o.v / o.R; o.b.position.set(Math.cos(a) * o.R, 0, Math.sin(a) * o.R); o.b.rotation.y = Math.atan2(-Math.sin(a) * Math.sign(o.v), Math.cos(a) * Math.sign(o.v)); o.roll.position.y = .12 * Math.sin(time * .9 + o.p); o.roll.rotation.set(.02 * Math.sin(time * .8 + o.p), 0, o.heel + .03 * Math.sin(time * .6 + o.p)); }
      if (gulls.visible) { birds.forEach((b, i) => { const a = b.p + time * b.v; V.set(b.x + Math.cos(a) * b.r, b.y + Math.sin(time * .4 + b.p) * 1.2, b.z + Math.sin(a) * b.r * .8); const s = Math.sign(b.v); gulls.setMatrixAt(i, M.compose(V, Q.setFromEuler(E.set(0, Math.atan2(-Math.sin(a) * s, Math.cos(a) * .8 * s), -.35 * s, 'YXZ')), one)); }); gulls.instanceMatrix.needsUpdate = true; }
    } };
}
