// 光の網目: 水面の格子を屈折させて底へ移し、上から見た1枚の画像に描く(設計書 2.3)
import * as THREE from 'three';
import { caustVert, caustFrag } from './shaders.js';

export function createCaustics(renderer, U, W) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    vertexShader: caustVert, fragmentShader: caustFrag,
    uniforms: { uWaves: U.uWaves, uWaveT: U.uWaveT, uWaveAmp: U.uWaveAmp, uSunAir: U.uSunAir, uSunW: U.uSunW,
      uDepth: { value: W.surfaceY - W.floorY }, uTileL: U.uTileL, uIor: { value: W.ior } },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  let mesh = null, rt = null;

  function build(res, grid) {
    if (mesh) { mesh.geometry.dispose(); scene.remove(mesh); }
    // 格子 [0,1]² を 3×3 枚(ずらしは aOff)。端の継ぎ目を消すため
    const g = new THREE.PlaneGeometry(1, 1, grid, grid);
    g.translate(0.5, 0.5, 0);
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = g.index; ig.setAttribute('position', g.getAttribute('position'));
    const off = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) off.push(i, j);
    ig.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(off), 2));
    ig.instanceCount = 9;
    mesh = new THREE.Mesh(ig, mat); mesh.frustumCulled = false; scene.add(mesh);
    if (!rt || rt.width !== res) {
      rt?.dispose();
      rt = new THREE.WebGLRenderTarget(res, res, {
        type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
      });
      U.uCaust.value = rt.texture;
    }
  }
  function render() {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 1); renderer.clear(true, false, false);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
  }
  return { build, render, get texture() { return rt.texture; }, dispose() { rt?.dispose(); mesh?.geometry.dispose(); mat.dispose(); } };
}
