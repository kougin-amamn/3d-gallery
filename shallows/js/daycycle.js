// 時間の移ろい: time.json のキーフレームを滑らかにつなぎ、光・水・空の値を共有の uniform に入れる(設計書 4)
import * as THREE from 'three';

const C = (a) => new THREE.Color(a[0]).multiplyScalar(a[1]);
const COLS = ['light', 'skyZen', 'skyHor', 'waterUp', 'waterHor', 'waterDeep', 'ambTop', 'ambBot'];
const NUMS = ['elev', 'body', 'caust', 'glow', 'exposure', 'stars', 'plankton'];

export function createDayCycle(U, keysRaw, ior) {
  const keys = keysRaw.map((k) => { const o = { ...k }; for (const c of COLS) o[c] = C(k[c]); return o; });
  const cur = { name: '', exposure: 1 };
  const tc = {}; for (const c of COLS) tc[c] = new THREE.Color();
  const air = new THREE.Vector3(), w = new THREE.Vector3();

  function evaluate(phase) {
    phase = ((phase % 1) + 1) % 1;
    let i = keys.length - 1;
    for (let k = 0; k < keys.length; k++) if (keys[k].phase <= phase) i = k;
    const a = keys[i], b = keys[(i + 1) % keys.length];
    const pb = b.phase <= a.phase ? b.phase + 1 : b.phase;
    const f0 = (phase - a.phase + (phase < a.phase ? 1 : 0)) / (pb - a.phase);
    const f = f0 * f0 * (3 - 2 * f0);
    const v = {};
    for (const n of NUMS) v[n] = a[n] + (b[n] - a[n]) * f;
    let daz = ((b.az - a.az + 540) % 360) - 180;
    v.az = a.az + daz * f;
    for (const c of COLS) tc[c].copy(a[c]).lerp(b[c], f);
    cur.name = f < 0.5 ? a.name : b.name;
    cur.exposure = v.exposure;

    // 光の向き: 水面の上と、屈折した水中
    const el = THREE.MathUtils.degToRad(Math.max(v.elev, 2.5)), az = THREE.MathUtils.degToRad(v.az);
    air.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
    const sinW = Math.cos(el) / ior;
    const hl = Math.hypot(air.x, air.z) || 1;
    w.set(air.x / hl * sinW, Math.sqrt(1 - sinW * sinW), air.z / hl * sinW);
    U.uSunAir.value.copy(air); U.uSunW.value.copy(w);
    U.uSunCol.value.copy(tc.light);
    U.uBodyCol.value.copy(tc.light).multiplyScalar(2.2);
    U.uBody.value = v.body;
    U.uSkyZen.value.copy(tc.skyZen); U.uSkyHor.value.copy(tc.skyHor);
    U.uWaterUp.value.copy(tc.waterUp); U.uWaterHor.value.copy(tc.waterHor); U.uWaterDeep.value.copy(tc.waterDeep);
    U.uAmbTop.value.copy(tc.ambTop); U.uAmbBot.value.copy(tc.ambBot);
    U.uCaustStr.value = v.caust; U.uGlow.value = v.glow; U.uStars.value = v.stars; U.uPlankton.value = v.plankton;
    cur.light = v.light; cur.day = THREE.MathUtils.clamp((tc.light.r + tc.light.g + tc.light.b) / 3 / 2.5, 0, 1);
    return cur;
  }
  return { evaluate, cur };
}
