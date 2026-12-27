// 走り・姿勢制御・砲塔の向き。
// - 走る: 演習場の中の決まった道(閉じた曲線)を、加速・減速しながら回る。曲がるときは左右の履帯の速さを変える。
// - 地面: 車体の前後左右の高さを測って、車全体を地面になじませる。
// - 姿勢制御: 車体だけを前後左右に傾け、高さを変える(足回りは地面に付いたまま)。
// - 砲塔: 向ける点(世界座標)があればその方向へ、なければ正面へ。走っていても向けた方向を保つ。
// 値は data/tank.json の drive / posture / aim。
import * as THREE from 'three';

export function createDrive(cfg, field, path, parts) {
  const D = cfg.drive, A = cfg.aim, PS = cfg.posture;
  const L = path.getLength();
  const state = { s: D.startS * L, v: 0, running: false, yaw: 0, aim: null, turretYaw: 0, turretV: 0, gunEl: 0, aimed: true, dist: 0, seen: null, goal: 0, posture: 'normal' };
  const post = { pitch: 0, roll: 0, h: 0 };
  const smooth = { pitch: 0, roll: 0, y: 0 };
  const { root } = parts;   // parts.tank は画質で入れ替わる
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();

  function poseAt(s) {
    const t = ((s / L) % 1 + 1) % 1;
    const p = path.getPointAt(t), d = path.getTangentAt(t);
    return { p, yaw: Math.atan2(d.x, d.z) };
  }

  // 地面になじませる: 前後・左右の高さの差から傾きを出す
  function fitGround(x, z, yaw, dt, instant) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const fx = sy, fz = cy, lx = cy, lz = -sy;   // 前 (+Z) と左 (+X) の向き
    const hf = field.heightAt(x + fx * D.probe[0], z + fz * D.probe[0]), hb = field.heightAt(x - fx * D.probe[0], z - fz * D.probe[0]);
    const hl = field.heightAt(x + lx * D.probe[1], z + lz * D.probe[1]), hr = field.heightAt(x - lx * D.probe[1], z - lz * D.probe[1]);
    const pitch = Math.atan2(hb - hf, D.probe[0] * 2), roll = Math.atan2(hl - hr, D.probe[1] * 2);   // 前が高いと前を上げ、左が高いと左を上げる
    const y = (hf + hb + hl + hr) / 4;
    const k = instant ? 1 : 1 - Math.exp(-dt * D.settle);
    smooth.pitch += (pitch - smooth.pitch) * k; smooth.roll += (roll - smooth.roll) * k; smooth.y += (y - smooth.y) * k;
    root.position.set(x, smooth.y, z);
    root.quaternion.setFromEuler(e.set(smooth.pitch, yaw, smooth.roll, 'YXZ'));
  }

  function update(dt, instant = false) {
    const { body: hull, turret, gun, rock } = parts.tank;
    // ---- 速さ ----
    const want = state.running ? D.speed : 0;
    const acc = want > state.v ? D.accel : D.brake;
    state.v += Math.sign(want - state.v) * Math.min(Math.abs(want - state.v), acc * dt);
    const ds = state.v * dt;
    const before = poseAt(state.s);
    state.s = (state.s + ds) % L; state.dist += ds;
    const now = poseAt(state.s);
    let dyaw = now.yaw - before.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    // 左(+X)の履帯は、左に曲がるとき遅くなる
    parts.tank.advance(ds - dyaw * D.trackX, ds + dyaw * D.trackX);
    state.yaw = now.yaw;
    fitGround(now.p.x, now.p.z, now.yaw, dt, instant);

    // ---- 姿勢制御(車体だけ) ----
    const P = PS.modes[state.posture] ?? PS.modes.normal;
    const kp = instant ? 1 : 1 - Math.exp(-dt * PS.speed);
    post.pitch += (THREE.MathUtils.degToRad(P[0]) - post.pitch) * kp;
    post.roll += (THREE.MathUtils.degToRad(P[1]) - post.roll) * kp;
    post.h += (P[2] - post.h) * kp;
    // 走っている間は、加速と減速で少し前後に揺れる
    const sway = THREE.MathUtils.clamp((want - state.v) * D.squat, -0.02, 0.02) * (state.running || state.v > 0.1 ? 1 : 0);
    hull.position.set(0, post.h, 0);
    hull.rotation.set(0, 0, 0);
    hull.position.y += PS.pivot[1];
    hull.position.z = PS.pivot[2];
    hull.rotation.set(post.pitch - sway + rock.pitch, 0, post.roll + rock.roll, 'YXZ');
    hull.translateY(-PS.pivot[1]); hull.translateZ(-PS.pivot[2]);

    // ---- 砲塔と主砲 ----
    let wantYaw = 0, wantEl = 0;
    if (state.aim) {
      hull.updateMatrixWorld(true);
      const local = turret.parent.worldToLocal(tmp.copy(state.aim));
      local.sub(turret.position);
      wantYaw = Math.atan2(local.x, local.z);
      const dist = Math.hypot(local.x, local.z);
      wantEl = THREE.MathUtils.clamp(Math.atan2(local.y - gun.position.y, dist - gun.position.z), THREE.MathUtils.degToRad(A.minEl), THREE.MathUtils.degToRad(A.maxEl));
    }
    const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v)), rad = THREE.MathUtils.degToRad, dy = wrap(wantYaw - state.turretYaw), de = wantEl - state.gunEl;
    if (instant) { state.turretYaw += dy; state.turretV = 0; state.gunEl = wantEl; }
    else if (dt > 0) {
      const top = rad(A.traverse), acc = rad(A.accel), same = state.seen === (state.aim?.tag ?? null);
      const lead = same ? THREE.MathUtils.clamp(wrap(wantYaw - state.goal) / dt, -top, top) : 0;   // 走っていても遅れずに追う
      const want = lead + Math.sign(dy) * Math.min(top, Math.sqrt(1.4 * acc * Math.abs(dy)), Math.abs(dy) / dt);
      state.turretV += THREE.MathUtils.clamp(want - state.turretV, -acc * 1.6 * dt, acc * 1.6 * dt);
      if (Math.abs(dy) < .0015 && Math.abs(state.turretV - lead) < .08) { state.turretYaw += dy; state.turretV = lead; } else state.turretYaw += state.turretV * dt;
      state.gunEl += THREE.MathUtils.clamp(de, -rad(A.elevate) * dt, rad(A.elevate) * dt);
    }
    state.goal = wantYaw; state.seen = state.aim?.tag ?? null; state.aimed = Math.abs(dy) < .004 && Math.abs(de) < .004;
    turret.rotation.y = state.turretYaw;
    gun.rotation.x = -state.gunEl;
  }

  return {
    state, path, length: L, update,
    setRunning(on) { state.running = on; },
    setPosture(id) { state.posture = id; },
    aimAt(p) { state.aim = p; },
    place(sFrac) { state.s = sFrac * L; update(0, true); },
  };
}
