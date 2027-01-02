// Turns road speed into engine speed and gear, with an automatic rider who changes gear.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Drive {
  constructor(cfg) { this.cfg = cfg; this.rpm = 0; this.gear = 0; this.load = 0; this.running = false; this.time = 0; this.shift = 0; this.shifted = false; this.hold = false; }
  use(cfg) { this.cfg = cfg; this.shift = 0; }      // 乗り換えたときの変速比など
  start() { if (!this.running) { this.running = true; this.time = 0; } }
  ratio(g) { const c = this.cfg; return c.primary * c.final * c.gears[g - 1] / c.wheel * 60 / 3.6; }          // crank rpm per km/h
  update(dt, speed, pull) {              // pull: -1 braking .. 1 full power
    const c = this.cfg; this.shifted = false; if (!this.running) { this.rpm = this.gear = this.load = 0; return; }
    this.time += dt; this.shift = Math.max(0, this.shift - dt); const t = this.time - c.crank; if (t < 0) { this.rpm = 0; return; }
    const cold = c.idle + (c.cold - c.idle) * Math.exp(-t / c.warm); let want = cold, g = this.gear;
    if (speed < .5) { this.gear = 0; if (this.hold) want = c.blip; }
    else if (c.cvt) {                   // 無段変速: gears は一番低い比と一番高い比。回転を aim に保つよう比が動き、発進は遠心クラッチが滑る
      this.gear = 1; const aim = c.up + (c.upHard - c.up) * clamp(pull, 0, 1); want = Math.max(cold, cold + (c.slip - cold) * clamp(pull * 3, 0, 1), Math.min(aim, speed * this.ratio(1)), speed * this.ratio(2)); if (this.hold) want = Math.min(c.redline, want + 900);
    } else { if (!g) g = 1; const up = c.up + (c.upHard - c.up) * clamp(pull, 0, 1); if (!this.shift && g < c.gears.length && speed * this.ratio(g) > up) { g++; this.shift = c.shift; } else if (!this.shift && g > 1 && speed * this.ratio(g) < c.down) { g--; this.shift = c.shift; } this.shifted = g !== this.gear && !!this.gear; this.gear = g; const road = speed * this.ratio(g); want = Math.max(road, cold + (g === 1 ? 900 * clamp(pull, 0, 1) : 0)); if (this.shift > c.shift * .45 && this.shift < c.shift) want *= .86; if (this.hold) want = Math.min(c.redline, want + 900); }
    const gap = want - this.rpm, rate = this.gear ? 14 : gap > 0 ? (this.hold ? 5.5 : 9) : 3.2; this.rpm += gap * Math.min(1, dt * rate); this.load += ((this.shift ? 0 : this.hold && gap > 200 ? 1 : clamp(pull, 0, 1)) - this.load) * Math.min(1, dt * 12);
  }
}
