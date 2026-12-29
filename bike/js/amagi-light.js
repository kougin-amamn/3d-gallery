// 旧天城トンネルの光: 木もれ日・木かげ・坑内の暗さ・電灯。画像は使わず、すべて計算で出す。値は data/amagi/course.json(docs/design/amagi.md)。
// 坑内の座標: s = 北の坑口からの距離、v = 中心からの左右(左が +)、h = 床からの高さ
import * as THREE from 'three';

export function tunnelFrame(geo, cfg) {
  const [ax, ay, az] = geo.tunnel.a, [bx, by, bz] = geo.tunnel.b, L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, hump = geo.tunnel.crown - (ay + by) / 2, l = cfg.lamps, n = Math.floor((L - l.from * 2) / l.gap) + 1, s0 = (L - (n - 1) * l.gap) / 2;
  const floor = (s) => { const t = Math.min(1, Math.max(0, s / L)); return ay + (by - ay) * t + hump * (1 - (2 * t - 1) ** 2); };
  return { L, ax, ay, az, bx, by, bz, dx, dz, hump, n, s0, gap: l.gap, floor, of(x, z, o = {}) { const p = x - ax, q = z - az; o.s = p * dx + q * dz; o.v = p * dz - q * dx; return o; }, at(s, v, h = 0, out = new THREE.Vector3()) { return out.set(ax + dx * s + dz * v, floor(s) + h, az + dz * s - dx * v); } };
}

export const NOISE = `
  float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }
  float fb(vec2 p){ return vn(p) * .55 + vn(p * 2.13 + 7.3) * .29 + vn(p * 4.31 + 1.7) * .16; }
`;

export function createLight(T, cfg) {
  const l = cfg.lamps, u = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uTun: { value: new THREE.Vector4(T.ax, T.az, T.dx, T.dz) }, uTunY: { value: new THREE.Vector4(T.ay, T.by, T.hump, T.L) }, uLampA: { value: new THREE.Vector4(T.s0, T.gap, T.n, l.height) }, uLampB: { value: new THREE.Vector2(l.side, 1) }, uLampC: { value: new THREE.Color(l.color) }, uShade: { value: .6 }, uTint: { value: new THREE.Vector3(1.12, 1.03, .74) }, uOpen: { value: .5 }, uTime: { value: 0 } };
  const COMMON = `${NOISE}
  uniform vec3 uSun, uLampC, uTint; uniform vec4 uTun, uTunY, uLampA; uniform vec2 uLampB; uniform float uShade, uOpen, uTime;
  vec2 tcoord(vec3 p){ vec2 q = p.xz - uTun.xy; return vec2(dot(q, uTun.zw), q.x * uTun.w - q.y * uTun.z); }
  float tfloor(float s){ float t = clamp(s / uTunY.w, 0., 1.), k = 2. * t - 1.; return mix(uTunY.x, uTunY.y, t) + uTunY.z * (1. - k * k); }
  float indoors(vec3 p){ vec2 c = tcoord(p); float d = min(c.x, uTunY.w - c.x); return smoothstep(-.12, .3, d) * step(abs(c.y), 2.9) * step(p.y, tfloor(c.x) + 4.75); }
  float daylight(vec3 p, float k){ vec2 c = tcoord(p); float d = max(0., min(c.x, uTunY.w - c.x)); return mix(1., .62 / (1. + d * d / 9.), k); }
  // 木もれ日: 日の向きに沿って地面へ落とした場所で決まる(同じ日の筋にある物は、同じ明るさになる)
  float dapple(vec3 p){ vec2 q = p.xz - uSun.xz / max(uSun.y, .22) * (p.y - 690.); q += .05 * vec2(sin(uTime * .9 + q.y * .5), cos(uTime * .7 + q.x * .4)); float a = vn(q * .21 + 3.1), b = vn(q * 1.05), c = vn(q * 3.3 + 5.), d = a * .52 + b * .30 + c * .18; return smoothstep(.0, .055, d - mix(.62, .40, uOpen)); }
  vec3 lamps(vec3 p, vec3 N, vec3 V, vec3 base, float rough, float wet){ vec2 c = tcoord(p); float h = p.y - tfloor(c.x), i0 = floor((c.x - uLampA.x) / uLampA.y + .5); vec3 sum = vec3(0.), nl = vec3(dot(N.xz, uTun.zw), N.x * uTun.w - N.z * uTun.z, N.y), vl = vec3(dot(V.xz, uTun.zw), V.x * uTun.w - V.z * uTun.z, V.y);
    for (int k = -1; k <= 1; k++) { float i = i0 + float(k); if (i < 0. || i >= uLampA.z) continue; vec3 L = vec3(uLampA.x + i * uLampA.y - c.x, (mod(i, 2.) < .5 ? 1. : -1.) * uLampB.x - c.y, uLampA.w - h); float d2 = dot(L, L); L /= sqrt(d2); float nd = max(0., dot(nl, L)), fall = 1. / (d2 + .06) * exp(-sqrt(d2) * .05); vec3 H = normalize(L + vl); float g = mix(14., 46., wet), sp = pow(max(0., dot(nl, H)), g) * (g + 8.) * .04 * mix(.03, .16, wet); sum += (base * .318 * (nd * .93 + .07) + sp * nd) * fall; }
    return (sum + base * .006 * smoothstep(3., 16., min(c.x, uTunY.w - c.x))) * uLampC * uLampB.y; }
`;
  let kinds = 0; const chunk = THREE.ShaderChunk, BEGIN = chunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunPart;').replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight ); if (abs(pointLight.distance - 7.77) < .01) directLight.color = vec3(0.);');
  // 材質に、この場所の光を当てる。color / normal / rough は、その前に足す GLSL
  function lit(mat, { vertHead = '', vert = '', head = '', color = '', map = null, normal = '', rough = '', dap = 1, tunnel = true, uniforms = {}, fog = true } = {}) {
    const base = mat.onBeforeCompile, tag = 'amagi' + kinds++, key = mat.customProgramCacheKey?.() ?? ''; mat.customProgramCacheKey = () => key + tag; mat.fog = fog;
    mat.onBeforeCompile = (q, r) => { base?.call(mat, q, r); Object.assign(q.uniforms, u, uniforms);
      q.vertexShader = 'varying vec3 vWp;\n' + vertHead + '\n' + q.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\nvec4 wq = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nwq = instanceMatrix * wq;\n#endif\nvWp = (modelMatrix * wq).xyz;\n${vert}`);
      q.fragmentShader = 'varying vec3 vWp; float bumpH = 0., wet = 0., near_ = 1., occ = 1.;\n' + COMMON + head + '\n' + q.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${color}`).replace('#include <map_fragment>', map ?? '#include <map_fragment>').replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
        .replace('#include <lights_fragment_begin>', `float inDoor = ${tunnel ? 'indoors(vWp)' : '0.'}, dayK = daylight(vWp, inDoor), sunPart = (1. - inDoor) * mix(.4, 1., occ) * ${dap ? `mix(mix(${(1 - dap).toFixed(2)}, 1., dapple(vWp)), .30, smoothstep(45., 130., length(vViewPosition)))` : '1.'};\n${BEGIN}`)
        .replace('#include <lights_fragment_maps>', `${chunk.lights_fragment_maps}\n{ float k = dayK * mix(uShade, 1., inDoor) * occ; vec3 tint = mix(uTint, vec3(1.08, 1., .84), inDoor); iblIrradiance *= k * tint; radiance *= k * tint * mix(.4, .55, wet); irradiance *= k; }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${tunnel ? 'if (inDoor > .01) reflectedLight.directDiffuse += inDoor * occ * lamps(vWp, inverseTransformDirection(normal, viewMatrix), normalize(cameraPosition - vWp), diffuseColor.rgb, roughnessFactor, wet);' : ''}`)
        .replace('#include <fog_fragment>', `#ifdef USE_FOG\nfloat fogK = smoothstep(fogNear, fogFar, vFogDepth) * (1. - ${tunnel ? 'indoors(vWp)' : '0.'}); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogK);\n#endif`);
    }; return mat;
  }
  // 計算した高さ(bumpH, m)から、面の向きを変える
  const BUMP = (k) => `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1), hx = dFdx(bumpH), hy = dFdy(bumpH); if (abs(hx) + abs(hy) > .05 + length(sx) * 2.) hx = hy = 0.; vec3 grad = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal - grad * ${k.toFixed(2)} * near_ * smoothstep(.04, .5, abs(dot(normal, normalize(vViewPosition))))); }`;
  // バイクにも同じ木もれ日が落ちるように、影だけを作る板(太陽とバイクの間に置く)
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); veil.castShadow = true; veil.frustumCulled = false; const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dm.onBeforeCompile = (q) => { Object.assign(q.uniforms, u); q.vertexShader = 'varying vec3 vWp;\n' + q.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;'); q.fragmentShader = 'varying vec3 vWp;\n' + q.fragmentShader.replace('void main() {', COMMON + 'void main() { if (dapple(vWp) > .5) discard;'); }; veil.customDepthMaterial = dm;
  return { u, lit, BUMP, veil, bin: [veil.geometry, veil.material, dm] };
}
