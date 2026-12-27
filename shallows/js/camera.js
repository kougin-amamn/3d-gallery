// 自動のカメラ: 砂地の中心のまわりをゆっくり漂い、ときどき水面を見上げる(設計書 5)
import * as THREE from 'three';
import { vnoise } from './world.js';

export function createAutoCamera(camera, C, heightAt, surfY, sunW) {
  const center = new THREE.Vector3(...C.center);
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), look = new THREE.Vector3(), fwd = new THREE.Vector3();
  let pull = 1;
  const smooth = (x) => x * x * (3 - 2 * x);
  // 見上げる重み(0〜1)。lookUpEvery 秒ごとに lookUpFor 秒
  function lookUpWeight(t) {
    const T = C.lookUpEvery, L = C.lookUpFor;
    const local = ((t - C.lookUpFirst) % T + T) % T;
    if (t < C.lookUpFirst - 4) return 0;
    const ramp = 4.5;
    if (local < ramp) return smooth(local / ramp);
    if (local < L - ramp) return 1;
    if (local < L) return smooth((L - local) / ramp);
    return 0;
  }
  function update(t) {
    const a = (t / C.lapSeconds) * Math.PI * 2 + (vnoise(t * 0.01, 1.3) - 0.5) * 1.2;
    const R = (C.radius + (vnoise(t * 0.013, 7.1) - 0.5) * 2 * C.radiusVar) * pull;
    pos.set(center.x + Math.cos(a) * R, 0, center.z + Math.sin(a) * R);
    const hN = vnoise(t * 0.017, 3.3);
    pos.y = Math.max(heightAt(pos.x, pos.z) + 0.6, C.height[0] + (C.height[1] - C.height[0]) * hN);
    tgt.set(center.x + (vnoise(t * 0.02, 11) - 0.5) * 3, center.y + (vnoise(t * 0.023, 13) - 0.5) * 0.8, center.z + (vnoise(t * 0.019, 17) - 0.5) * 3);
    // 見上げ: 進む向きの少し先の、水面の近く
    const u = lookUpWeight(t);
    if (u > 0) {
      fwd.subVectors(tgt, pos).setY(0).normalize();
      // 太陽か月の方へ向き直る(窓の縁に光の円が入る)
      const sx = sunW.x, sz = sunW.z, sl = Math.hypot(sx, sz);
      if (sl > 0.05) fwd.lerp(new THREE.Vector3(sx / sl, 0, sz / sl), 0.75).normalize();
      look.copy(pos).addScaledVector(fwd, 1.9); look.y = surfY;
      tgt.lerp(look, u);
    }
    camera.position.copy(pos);
    camera.lookAt(tgt);
    return u;
  }
  return { update, setPull(p) { pull = p; } };
}
