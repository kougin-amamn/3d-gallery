// 走る: 道に沿って進み、曲がりの手前で速さを落とし、曲がりで傾く。
import * as THREE from 'three';
const G = 9.8, clamp = THREE.MathUtils.clamp;
export function createRide(cfg, route) {
  const R = { ...cfg.ride }, root = new THREE.Group(), f = {}, q = {}; root.name = 'bike'; root.rotation.order = 'YXZ';
  let maxBank = 0, side = 1; const tune = (o) => { Object.assign(R, o); maxBank = THREE.MathUtils.degToRad(R.maxLeanDeg); side = G * Math.tan(maxBank); };      // バイクごとの加減速と傾きの上限
  const st = { running: false, v: 0, s: route.start ?? R.start, goal: 0, bank: 0, steer: 0, pull: 0 };
  if (route.offset != null) cfg = { ...cfg, ride: { ...cfg.ride, offset: route.offset } }; R.offset = cfg.ride.offset;      // 1車線の道では、中央の近くを走る
  function place() { route.at(st.s, f); root.position.set(f.x + f.tz * R.offset, f.y + .03 * (1 - R.offset / (route.lane ?? cfg.island.road.lane)), f.z - f.tx * R.offset); root.rotation.set(-Math.asin(clamp(f.grade, -.3, .3)), Math.atan2(f.tx, f.tz), 0); }
  // この先の曲がりを、決めた傾きの中で通れる速さ
  function allowed() { let best = 1e3; const look = st.v * st.v / (2 * R.brake) + 12; for (let d = 0; d < look; d += 3) { const k = Math.abs(route.at(st.s + d, q).k), vc = Math.sqrt(side / Math.max(k, 1e-4)); best = Math.min(best, Math.sqrt(vc * vc + 2 * R.brake * d)); } return best; }
  place();
  return { root, state: st, place, tune, setRunning(on) { st.running = on; }, setSpeed(kmh) { st.goal = kmh / 3.6; },
    update(dt) {
      if (!dt) return; const want = st.running ? Math.min(st.goal, allowed()) : 0, up = R.accel * Math.max(.1, 1 - st.v / R.top), old = st.v; st.v += clamp(want - st.v, -(st.running ? R.brake * 1.15 : R.stop) * dt, up * dt); if (st.v < .02 && !st.running) st.v = 0;
      st.pull += (clamp((st.v - old) / dt / R.accel, -1, 1) - st.pull) * Math.min(1, dt * 7); route.at(st.s, f); st.s = (st.s + st.v * dt / (1 - f.k * R.offset)) % route.length; place();
      const near = route.at(st.s + st.v * .35, q).k; st.bank += (clamp(Math.atan(st.v * st.v * near / G), -maxBank * 1.1, maxBank * 1.1) - st.bank) * Math.min(1, dt * 5); st.steer += (clamp(Math.atan(1.52 * f.k) * .9, -.3, .3) - st.steer) * Math.min(1, dt * 5);
    } };
}
