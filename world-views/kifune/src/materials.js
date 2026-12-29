// Blender の材質の色と模様を、画像なしで計算して塗る。夜の明かりは3Dの格子から読む
import * as THREE from 'three';
export const shared = { noise: { value: null }, lightA: { value: null }, lightB: { value: null }, boxMin: { value: new THREE.Vector3() }, boxSize: { value: new THREE.Vector3(1, 1, 1) }, lampMax: { value: 1 }, lamps: { value: 0 } };
export const LAMP = `
uniform sampler3D lightA,lightB;uniform vec3 boxMin,boxSize;uniform float lampMax,lamps;
vec3 lampLight(vec3 p,vec3 n,float wrap){vec3 q=(p+n*.45-boxMin+.5)/boxSize;vec3 e=texture(lightA,q).rgb;e*=e*lampMax;vec3 d=texture(lightB,q).rgb*2.-1.;
 return e*lamps*2.3*mix(.3+.9*max(0.,dot(n,d)),.36,wrap);}`;
export function noiseTexture() {   // くり返せる3D雑音。1回計算して使い回す
  const n = 64, out = new Uint8Array(n * n * n), acc = new Float32Array(n * n * n); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, sm = t => t * t * (3 - 2 * t);
  for (const [c, a] of [[8, .5], [16, .28], [32, .15], [64, .07]]) {
    const g = Float32Array.from({ length: c * c * c }, rnd), at = (x, y, z) => g[(z % c) * c * c + (y % c) * c + x % c], s = c / n;
    for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const X = x * s, Y = y * s, Z = z * s, x0 = X | 0, y0 = Y | 0, z0 = Z | 0, u = sm(X - x0), v = sm(Y - y0), w = sm(Z - z0), L = (p, q, t) => p + (q - p) * t;
      acc[i] += a * L(L(L(at(x0, y0, z0), at(x0 + 1, y0, z0), u), L(at(x0, y0 + 1, z0), at(x0 + 1, y0 + 1, z0), u), v), L(L(at(x0, y0, z0 + 1), at(x0 + 1, y0, z0 + 1), u), L(at(x0, y0 + 1, z0 + 1), at(x0 + 1, y0 + 1, z0 + 1), u), v), w);
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = acc[i] * 255;
  const t = new THREE.Data3DTexture(out, n, n, n); t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
export function makeMaterial(d, bake = false) {
  const leaf = d.kind === 'leafm', C = bake ? THREE.MeshBasicMaterial : leaf ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
  const m = new C({ color: d.kind === 'flat' ? d.a : '#ffffff', side: THREE.DoubleSide }); m.name = d.name;
  if (!bake && !leaf) { m.roughness = d.rough; m.metalness = d.metal || 0; }
  const glow = { 灯火: ['#ffa552', 3.4], 提灯: ['#ffbd78', 1.9], 硝子: ['#ff9d4a', .3] }[d.name]; if (glow && !bake) { m.emissive.set(glow[0]); m.emissiveIntensity = 0; m.userData.glow = glow[1]; }
  const flat = d.kind === 'flat', wood = d.kind === 'wood';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, { cA: { value: new THREE.Color(d.a) }, cB: { value: new THREE.Color(d.b) }, sc: { value: d.scale }, moss: { value: d.moss } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vP,vW,vNw;varying float vR;${leaf || flat ? '' : 'attribute vec4 _rnd;'}${wood ? 'attribute vec3 _gr;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{vec4 w=vec4(position,1.);vec3 nn=${leaf ? 'vec3(0,1,0)' : 'normal'};
#ifdef USE_INSTANCING
w=instanceMatrix*w;nn=mat3(instanceMatrix)*nn;
#endif
vP=vW=(modelMatrix*w).xyz;vNw=${leaf ? 'vec3(0,1,0)' : 'normalize(mat3(modelMatrix)*nn)'};
vR=${leaf ? 'fract(sin(float(gl_VertexID/FAN)*12.9898)*43758.5453)' : flat ? '.5' : '_rnd.x'};${wood ? 'vP=_gr/256.;' : ''}}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vP,vW,vNw;varying float vR;uniform vec3 cA,cB;uniform float sc,moss;uniform sampler3D noise;${bake ? '' : LAMP}`)
      .replace('#include <color_fragment>', flat ? '' : leaf ? 'diffuseColor.rgb=mix(cA,cB,vR)*.95;' : wood ? `
float k=texture(noise,vP*vec3(.24,2.8,2.8)*sc).r;diffuseColor.rgb=mix(cA,cB,smoothstep(.3,.7,k))*(.86+.3*vR);` : `
float k=texture(noise,vP*sc*.125).r;diffuseColor.rgb=mix(cA,cB,smoothstep(.28,.72,k))*(.62+.72*vR);
if(moss>0.){float g=texture(noise,vP*.14+.37).r+.16*vNw.y;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.095,.125,.024)*(.5+k),smoothstep(.80-.42*moss,.90-.40*moss,g));}`);
    if (leaf && !bake) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal=normalize(normal*.45+(viewMatrix*vec4(0.,1.,0.,0.)).xyz);`).replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
reflectedLight.directDiffuse+=reflectedLight.directDiffuse*vec3(.35,.4,.1);`);
    if (!bake) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
if(lamps>0.)reflectedLight.indirectDiffuse+=diffuseColor.rgb*lampLight(vW,${leaf ? 'vec3(0,1,0),1.' : 'inverseTransformDirection(normal,viewMatrix),0.'});`);
  };
  if (leaf) { m.flatShading = true; m.defines = { ...m.defines, FAN: d.fan }; }
  m.customProgramCacheKey = () => [d.kind, d.fan, bake].join(); return m;
}
