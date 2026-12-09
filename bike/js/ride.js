// 状態と動き: エンジン、ライト、サイドスタンド、ハンドル、走る(道に沿って、曲がりで傾く)。
import * as THREE from 'three';

export function createRide(cfg, bike, curve, sound) {
  const R = cfg.ride, L = cfg.lights, len = curve.getLength();
  const st = {
    engine: false, light: false, stand: 1, standTarget: 1, steer: 0, steerTarget: 0,
    running: false, v: 0, s: R.startS, lean: 0, rpm: 0, t: 0, startAt: 0,
  };
  const p = new THREE.Vector3(), tg = new THREE.Vector3(), tg2 = new THREE.Vector3();
  const maxSteer = THREE.MathUtils.degToRad(cfg.steer.maxDeg);

  function place() {
    const u = ((st.s % len) + len) % len / len;
    curve.getPointAt(u, p); curve.getTangentAt(u, tg);
    bike.root.position.copy(p);
    bike.root.rotation.y = Math.atan2(tg.x, tg.z);
  }
  function curvature() {   // 曲がりの強さ(左へ曲がると +)
    const u = ((st.s % len) + len) % len / len, du = 1.5 / len;
    curve.getTangentAt(u, tg); curve.getTangentAt((u + du) % 1, tg2);
    const ang = Math.atan2(tg.x * tg2.z - tg.z * tg2.x, tg.x * tg2.x + tg.z * tg2.z);
    return -ang / 1.5;
  }
  function setLight(on) {
    st.light = on;
    const M = bike.M;
    M.headGlass.emissiveIntensity = on ? 2.4 : 0; M.headGlass.opacity = on ? 0.9 : 0.38; M.reflector.emissiveIntensity = on ? 1.4 : 0;
    M.tail.emissiveIntensity = on ? 3.5 : 0.05; M.meter.emissiveIntensity = on || st.engine ? 1.6 : 0;
    bike.headSpot.intensity = on ? L.headIntensity : 0; bike.tailLight.intensity = on ? 0.35 : 0;
  }
  async function setEngine(on) {
    if (on === st.engine) return;
    st.engine = on; st.startAt = st.t;
    bike.M.meter.emissiveIntensity = on || st.light ? 1.6 : 0;
    if (on) { try { await sound.start(R.idleRpm); } catch { } } else { sound.stop(); if (st.running) setRunning(false); }
  }
  function setStand(down) { st.standTarget = down ? 1 : 0; if (down && st.running) setRunning(false); }
  function setSteer(k) { st.steerTarget = THREE.MathUtils.clamp(k, -1, 1); }
  function setRunning(on) {
    st.running = on;
    if (on) { setStand(false); setEngine(true); if (!st.light) setLight(true); }
  }

  place();
  return {
    state: st, setLight, setEngine, setStand, setSteer, setRunning, place,
    update(dt) {
      st.t += dt;
      // スタンド
      st.stand += THREE.MathUtils.clamp(st.standTarget - st.stand, -dt * 2.2, dt * 2.2);
      bike.standQ(st.stand);
      // 速さ: スタンドが上がってから発進
      const go = st.running && st.stand < 0.02 && st.engine && st.t - st.startAt > 1.0;
      const target = go ? R.speed : 0;
      st.v += THREE.MathUtils.clamp(target - st.v, -R.accel * 1.4 * dt, R.accel * dt);
      if (st.v < 0.01 && !st.running) st.v = 0;
      st.s += st.v * dt;
      place();
      // 傾き: 走っているときは曲がりから、止まっているときはスタンドから(左へ = +X が下がる)
      const k = curvature();
      const leanRide = Math.atan((st.v * st.v * k) / 9.8);
      const leanMax = THREE.MathUtils.degToRad(R.maxLeanDeg);
      const want = st.v > 0.3 ? THREE.MathUtils.clamp(leanRide, -leanMax, leanMax) : st.stand * bike.standLean;
      st.lean += (want - st.lean) * Math.min(1, dt * 3);
      bike.lean.rotation.z = -st.lean;
      // ハンドル: 走っているときは曲がりに合わせて少し、止まっているときは操作のまま
      const steerWant = st.v > 0.3 ? THREE.MathUtils.clamp(Math.atan(1.52 * k) * 1.2, -0.3, 0.3) : st.steerTarget * maxSteer;
      st.steer += (steerWant - st.steer) * Math.min(1, dt * 4);
      bike.steer.rotation.y = st.steer;
      // 車輪
      bike.frontWheel.rotation.x += (st.v / cfg.wheels.front.r) * dt;
      bike.rearWheel.rotation.x += (st.v / cfg.wheels.rear.r) * dt;
      // エンジンの回転と振動
      const rpmWant = st.engine ? R.idleRpm + (R.maxRpm - R.idleRpm) * Math.min(1, st.v / R.speed) * 0.55 + (go && st.v < R.speed * 0.9 ? 1200 : 0) : 0;
      st.rpm += (rpmWant - st.rpm) * Math.min(1, dt * 3);
      sound.setRpm(Math.max(st.rpm, 1));
      const vib = st.engine ? 0.0009 * (st.v > 0.3 ? 0.5 : 1) : 0, w = (st.rpm / 60) * Math.PI * 2;
      bike.body.position.y = vib * Math.sin(st.t * w);
      bike.body.rotation.x = vib * 0.6 * Math.sin(st.t * w * 0.5 + 1);
    },
  };
}
