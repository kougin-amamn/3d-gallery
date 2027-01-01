// 素材の細かな肌(全車で使える): 画像を使わず、部品に固定した座標の凹凸を計算で描く。遠くて見分けられない細かさになると自動で消える
// 値は各バイクの rig.json の surface に書く: { 材質の名前: { kind, size(m), amp(m), axis?, heat? } }
//  grain = 鋳物の肌・シボ・ゴム、brush = axis の向きに磨いた筋、ring = 車軸のまわりの筋(ブレーキの円盤)、flake = メタリック塗装の粒
import * as THREE from 'three';

const NOISE = `
varying vec3 sP; uniform vec4 sK; uniform vec3 sAxis;
float sHash(vec3 p) { p = fract(p * vec3(.1031, .1130, .1370)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float sNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
vec3 sBump(vec3 N, vec2 dH, float side) { vec3 q = -vViewPosition, x = dFdx(q), y = dFdy(q), a = cross(y, N), b = cross(N, x); float d = dot(x, a) * side; return normalize(abs(d) * N - sign(d) * (dH.x * a + dH.y * b)); }
`;
const HEIGHT = {
  grain: 'float sH(vec3 p) { p /= sK.x; return (sNoise(p) + .5 * sNoise(p * 2.3 + 7.)) * sK.y; }',
  brush: 'float sH(vec3 p) { p = (p - sAxis * dot(p, sAxis) * .985) / sK.x; return (sNoise(p) + .5 * sNoise(p * 2.7 + 3.)) * sK.y; }',
  ring: 'float sH(vec3 p) { float r = length(p.yz) / sK.x, t = atan(p.z, p.y) * 1.5; return (sNoise(vec3(r, t, 0.)) + .5 * sNoise(vec3(r * 2.7, t, 5.))) * sK.y; }',
};

export function surface(m, { kind, size, amp, axis = [1, 0, 0], heat }) {
  const base = m.onBeforeCompile, key = m.customProgramCacheKey(), u = { sK: { value: new THREE.Vector4(size, amp, 0, 0) }, sAxis: { value: new THREE.Vector3(...axis).normalize() } };
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); Object.assign(s.uniforms, u);
    s.vertexShader = 'varying vec3 sP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsP = position * length(modelMatrix[0].xyz);');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${NOISE}${HEIGHT[kind] ?? ''}\nvoid main() {`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 sx = dFdx(sP), sy = dFdy(sP); float fine = length(sx) + length(sy);
        ${kind === 'flake' ? `float seen = 1. - smoothstep(.6, 3., fine / sK.x); vec3 c = floor(sP / sK.x); normal = normalize(normal + (vec3(sHash(c), sHash(c + 17.), sHash(c + 41.)) - .5) * sK.y * (.10 + .90 * seen));`
          : `float seen = 1. - smoothstep(.35, 1.1, fine / sK.x); if (seen > 0.) { float h = sH(sP); normal = sBump(normal, vec2(sH(sP + sx) - h, sH(sP + sy) - h) * seen, faceDirection); }`} }`);
    // 排気管の焼け色: 頂点カラーの緑に入れた熱の強さ(0〜1)で、金色 → 紫 → 青へ
    if (heat) s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n{ float h = vColor.g; vec3 t = mix(vec3(1.), vec3(1.04, .84, .52), smoothstep(.0, .5, h)); t = mix(t, vec3(.74, .55, .62), smoothstep(.55, .8, h)); t = mix(t, vec3(.52, .58, .78), smoothstep(.82, 1., h)); diffuseColor.rgb *= t; }');
  };
  m.customProgramCacheKey = () => `${key}-surface-${kind}${heat ? '-heat' : ''}`;
}
