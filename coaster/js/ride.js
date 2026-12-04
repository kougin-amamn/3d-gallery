// 走りの計算: 坂の重力・転がりの抵抗・空気の抵抗から速さを決める。
// 巻き上げはチェーンで一定の速さ、ブレーキ区間は決めた速さまで落とし、駅の真ん中で止まる。
// s は中心線に沿った距離(m)で、編成の先頭の位置。

export function createRide(line, R) {
  const L = line.L;
  const st = line.ranges.station?.[0] ?? [0, 20];
  const stopAt = (st[0] + st[1]) / 2;                 // 駅で止まる位置(先頭)
  const liftR = line.ranges.lift ?? [];
  const brakeR = line.ranges.brake ?? [];
  const driveEnd = liftR[0]?.[0] ?? stopAt + 30;      // 駅から巻き上げまではタイヤで押し出す
  const inR = (rs, s) => rs.some(([a, b]) => s >= a && s <= b);
  const ahead = (from, to) => ((to - from) % L + L) % L;   // from から進んで to までの距離

  const f = {};
  const state = {
    s: stopAt, v: 0, running: false, dwell: 0, lap: 0, trav: 0,
    phase: 'station',        // station(駅で停車)/ moving
    speedScale: 1,
  };

  // 編成の中心の傾きで加速度を求める(先頭だけだとループで不自然になる)
  function slopeAt(s) {
    let y = 0;
    for (let c = 0; c < R.cars; c++) y += line.frameAt(s - R.carGap * (c + 0.5), f).tan.y;
    return y / R.cars;
  }

  function step(dt) {
    if (state.phase === 'station') {
      if (!state.running) return;
      state.dwell -= dt;
      if (state.dwell > 0) return;
      state.phase = 'moving'; state.trav = 0;
      state.v = R.launchSpeed;
    }
    const sub = Math.max(1, Math.ceil(dt / 0.005));
    const h = dt / sub;
    for (let i = 0; i < sub; i++) {
      const s = line.wrap(state.s);
      let a = -R.g * slopeAt(s) - R.rolling * R.g - R.drag * state.v * state.v;
      let v = state.v + a * h;
      if (ahead(stopAt, s) < ahead(stopAt, driveEnd) && state.trav < 200 && v < R.driveSpeed) v = Math.min(R.driveSpeed, state.v + R.liftAccel * h);
      if (inR(liftR, s) && v < R.liftSpeed) v = Math.min(R.liftSpeed, state.v + R.liftAccel * h);
      if (inR(brakeR, s) && v > R.brakeSpeed) v = Math.max(R.brakeSpeed, state.v - R.brakeDecel * h);
      // 駅に入ったら、止まる位置で0になるように落とす
      const toStop = ahead(s, stopAt);
      if (toStop < R.stationApproach) {
        const vmax = Math.max(0.15, Math.sqrt(2 * R.stationDecel * toStop));
        if (v > vmax) v = vmax;
        if (state.running && v < R.stationCreep && toStop > 0.5) v = R.stationCreep;   // 止まる手前でじりじり寄せる
      }
      v = Math.max(v, R.minSpeed);
      state.s += v * h; state.trav += v * h;
      state.v = v;
      if (toStop < 0.05 && state.trav > 20) {
        state.s = stopAt; state.v = 0; state.phase = 'station'; state.dwell = R.dwell; state.lap++;
        return;   // 駅に着いたら、この回の計算はここまで
      }
    }
    state.s = line.wrap(state.s);
  }

  return {
    state, stopAt,
    update(dt) { step(dt * state.speedScale); },
    setRunning(on) { state.running = on; if (on && state.phase === 'station') state.dwell = Math.min(state.dwell, R.startDelay); },
    reset() { state.s = stopAt; state.v = 0; state.phase = 'station'; state.dwell = 0; },
  };
}
