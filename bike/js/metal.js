// 金属の見え方(全車共通): メッキ・鉄とステンレス・アルミを分け、金属だけに明暗のはっきりした映り込みを使う。
// 空と地面のほかに、道ばたの暗い帯と、バイク自身・足元の影が映る。調整値は data/bike.json の metal
import * as THREE from 'three';

export function createMetal(renderer, cfg, root) {
  const inv = { value: new THREE.Matrix4() }, envs = {}, of = new Map(); for (const [k, g] of Object.entries(cfg.kinds)) for (const n of g.names) of.set(n, k);
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, land: { value: new THREE.Color() }, road: { value: new THREE.Color() }, glow: { value: 1 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 a, b, sunC, sun, land, road; uniform float glow; varying vec3 d;
      void main(){ vec3 v = normalize(d); float y = v.y, t = atan(v.z, v.x);
        float hill = .055 + .05 * sin(t * 2. + 1.) + .03 * sin(t * 5. + .4) + .015 * sin(t * 13.);
        vec3 sky = mix(b, a, pow(clamp(y, 0., 1.), .55)) * mix(1., .62, smoothstep(.25, 1., y)); float m = max(dot(v, sun), 0.); sky += sunC * glow * (pow(m, 6.) * .5 + pow(m, 60.) * 3.);
        vec3 ground = mix(land, road, smoothstep(.02, .22, -y)); ground *= mix(1., .35, smoothstep(.35, .95, -y));
        vec3 c = mix(ground, sky, smoothstep(hill, hill + .035, y)); c = mix(c, land * .45, smoothstep(-.03, .0, y) * (1. - smoothstep(hill, hill + .035, y)));
        gl_FragColor = vec4(c, 1.); }` }), ball = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), mat), scene = new THREE.Scene(); scene.add(ball);
  function envOf(id, t) {
    if (envs[id]) return envs[id].texture; const u = mat.uniforms, g = cfg.surroundings; u.a.value.set(t.sky.top); u.b.value.set(t.sky.horizon); u.sunC.value.set(t.sky.disc); u.sun.value.set(...t.sun.from).normalize(); u.glow.value = id === 'night' ? .3 : 1;
    u.land.value.set(g.land).multiplyScalar(g.light[id] ?? 1); u.road.value.set(g.road).multiplyScalar(g.light[id] ?? 1); const pm = new THREE.PMREMGenerator(renderer); envs[id] = pm.fromScene(scene, .004, 1, 100); pm.dispose(); return envs[id].texture;
  }
  // 反射した先に車体や足元の影があれば、暗く映す。heat は排気管の付け根の焼け色(場所・半径・強さ)
  function mirror(m, kind, heat) {
    const base = m.onBeforeCompile, key = m.customProgramCacheKey?.() ?? '', H = heat && cfg.kinds[kind].heat;
    m.onBeforeCompile = (s, r) => {
      base?.call(m, s, r); s.uniforms.bikeInv = inv; if (H) s.uniforms.heatAt = { value: new THREE.Vector4(...heat.at, heat.radius) };
      s.vertexShader = 'uniform mat4 bikeInv; varying vec3 bP, bN;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 bw = vec4(transformed, 1.); vec3 bn = objectNormal;
        #ifdef USE_INSTANCING
          bw = instanceMatrix * bw; bn = mat3(instanceMatrix) * bn;
        #endif
        bP = (bikeInv * modelMatrix * bw).xyz; bN = mat3(bikeInv) * mat3(modelMatrix) * bn;`);
      s.fragmentShader = 'uniform mat4 bikeInv; varying vec3 bP, bN;\n' + (H ? 'uniform vec4 heatAt;\n' : '') + s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 eye = normalize(bP - (bikeInv * vec4(cameraPosition, 1.)).xyz), N = normalize(bN); if (dot(N, eye) > 0.) N = -N; vec3 R = reflect(eye, N), P = bP;
          vec3 C = (P - vec3(0., .55, -.05)) / vec3(.20, .42, .85), D = R / vec3(.20, .42, .85); float t = max(0., -dot(C, D) / dot(D, D)), body = (1. - smoothstep(.55, 1.15, length(C + D * t))) * smoothstep(.0, .25, t) * smoothstep(-.1, .35, dot(R, N));
          float floor_ = 0.; if (R.y < -.02) { vec3 q = P + R * (P.y / -R.y); floor_ = (1. - smoothstep(.5, 1.25, length(q.xz / vec2(.55, 1.25)))) * smoothstep(-.02, -.2, R.y); }
          reflectedLight.indirectSpecular *= (1. - ${(.80 * cfg.kinds[kind].self).toFixed(3)} * body) * (1. - ${(.5 * cfg.kinds[kind].self).toFixed(3)} * floor_); }`);
      if (H) s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        { float h = 1. - smoothstep(.0, heatAt.w, length((bP - heatAt.xyz) * vec3(.55, 1., 1.))); vec3 tint = mix(vec3(1.), vec3(1.04, .86, .56), smoothstep(.0, .5, h)); tint = mix(tint, vec3(.72, .56, .70), smoothstep(.5, .78, h)); tint = mix(tint, vec3(.50, .58, .80), smoothstep(.80, 1., h)); diffuseColor.rgb *= mix(vec3(1.), tint, ${H.toFixed(2)}); }`);
    };
    m.customProgramCacheKey = () => `${key}-metal-${kind}${H ? '-heat' : ''}`; m.needsUpdate = true;
  }
  const seen = new WeakSet();
  return {
    // 読み込んだバイクに1回: 種類ごとの色・粗さにする
    fit(bike, heat) { for (const [n, m] of Object.entries(bike.materials)) { const k = of.get(n); if (!k || seen.has(m)) continue; seen.add(m); const g = cfg.kinds[k]; m.color.multiplyScalar(g.tone); if (g.max) { const l = Math.max(m.color.r, m.color.g, m.color.b); if (l > g.max) m.color.multiplyScalar(g.max / l); } m.metalness = Math.max(m.metalness, g.metal); m.roughness = Math.max(m.roughness, g.rough); mirror(m, k, heat); } },
    // 時間帯が変わるたび(車体の映り込みを決めたあと)
    light(bike, id, t) { const map = envOf(id, t); for (const [n, m] of Object.entries(bike.materials)) { const k = of.get(n); if (!k) continue; m.envMap = map; m.envMapIntensity = cfg.kinds[k].env * (cfg.strength[id] ?? 1); } },
    update() { inv.value.copy(root.matrixWorld).invert(); },
    dispose() { Object.values(envs).forEach((e) => e.dispose()); mat.dispose(); ball.geometry.dispose(); },
  };
}
