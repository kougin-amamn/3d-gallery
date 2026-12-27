// 音: エンジン・履帯・砲声・着弾を、測った値(data/sound.json)からその場で作る。音声ファイルは使わない
const db = (v) => 10 ** (v / 20), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), rand = () => Math.random() * 2 - 1;

export class TankSound {
  constructor(ctx, cfg) {
    this.ctx = ctx; this.cfg = cfg; this.next = null; this.rpm = 0; this.startAt = null;
    const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }; this.g = g;
    this.out = g(cfg.volume); const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -8; limit.knee.value = 6; limit.ratio.value = 10; limit.attack.value = .002; limit.release.value = .12;
    this.pan = ctx.createStereoPanner(); this.near = g(1, this.pan); this.pan.connect(limit); limit.connect(this.out); this.out.connect(ctx.destination);
    const echo = ctx.createConvolver(); echo.buffer = this.hills(cfg.echo.seconds); this.echo = g(cfg.echo.level, echo); echo.connect(limit);
    this.white = this.make(4, (d) => { for (let i = 0; i < d.length; i++) d[i] = rand(); });

    // engine: one loop of 32 turns at idle speed, played faster for higher revs
    const e = cfg.engine; this.engine = g(0, this.near); this.duck = g(1, this.engine);
    this.loop = ctx.createBufferSource(); this.loop.buffer = this.motor(); this.loop.loop = true; this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 900; this.tone.Q.value = .4; this.loop.connect(this.tone); this.tone.connect(this.duck); this.loop.start();
    this.air = g(0, this.duck); const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 4200; soft.connect(this.air); this.puff = g(1, soft);                       // intake, exhaust and valve noise, pulsing with the firing
    e.noise.forEach(([f, q, v]) => this.bed(f, q, v * 2.6, this.puff));
    this.pulse = ctx.createBufferSource(); this.pulse.buffer = this.pulses(); this.pulse.loop = true; const pd = g(.75, this.puff.gain); this.pulse.connect(pd); this.pulse.start();
    this.whine = ctx.createOscillator(); this.whine.type = 'triangle'; this.whineGain = g(0, this.near); this.whine.connect(this.whineGain); this.whine.start();
    // tracks
    this.tracks = g(0, this.near); this.trackTone = ctx.createBiquadFilter(); this.trackTone.type = 'lowpass'; this.trackTone.frequency.value = 900; this.trackTone.connect(this.tracks); cfg.tracks.bands.forEach(([f, q, v]) => this.bed(f, q, v, this.trackTone));
    this.servo = ctx.createOscillator(); this.servo.type = 'sawtooth'; const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 900; sf.Q.value = 1.1; this.servoGain = g(0, this.near); this.servo.connect(sf); sf.connect(this.servoGain); this.servo.start();
    this.clanks = Array.from({ length: 6 }, () => this.clank());
  }
  make(sec, fill, ch = 1) { const r = this.ctx.sampleRate, b = this.ctx.createBuffer(ch, Math.ceil(sec * r), r); for (let c = 0; c < ch; c++) fill(b.getChannelData(c), r); return b; }
  bed(f, q, v, to) { const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), g = this.g(v, to); s.buffer = this.white; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; s.connect(b); b.connect(g); s.start(0, Math.random() * 3); }
  hills(sec) { return this.make(sec, (d, r) => { let l = 0; for (let i = 0; i < d.length; i++) { const t = i / r; l += (rand() - l) * (.03 + .30 * Math.exp(-t * 2)); d[i] = l * (t < .02 ? 0 : .35 * Math.exp(-t * 9) + .30 * Math.exp(-t * 1.5) * clamp((t - .12) * 5) * (1 + .5 * Math.sin(t * 9) * Math.exp(-t))) * clamp((sec - t) * 3); } }, 2); }
  motor() {        // sum of the measured orders; each turn varies a little, like a real diesel
    const { idleRpm, orders } = this.cfg.engine, turns = 32, f0 = idleRpm / 60;
    return this.make(turns / f0, (d, r) => {
      const n = d.length; for (const [o, v] of orders) {
        const amp = db(v) * .5, ph = o % 4 === 0 ? 0 : Math.random() * 6.283, a = [1, 2, 3, 5].map((k) => [k, rand() * .16, Math.random() * 6.283]);
        for (let i = 0; i < n; i++) { const t = i / n; let m = 1, w = 0; for (const [k, x, p] of a) { const s = Math.sin(6.28318 * k * t + p); m += s * x; w += s * x * .5; } d[i] += Math.sin(6.28318 * o * turns * t + ph + w) * amp * m; }
      }
      for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * 1.3) * .8;
    });
  }
  pulses() { const { idleRpm } = this.cfg.engine, fires = 128; return this.make(fires / (idleRpm / 15), (d) => { const amp = Array.from({ length: fires }, (_, i) => .7 + .3 * [1, .7, .9, .6, 1, .8, .65, .9][i % 8] + rand() * .12); for (let i = 0; i < d.length; i++) { const x = i / d.length * fires, k = Math.floor(x), f = x - k; d[i] = amp[k] * (Math.exp(-f * 4.5) * clamp(f * 14) * 2.1 - .75); } }); }
  clank() {        // one track link meeting a wheel: short, damped steel
    const f = [310, 720, 1240, 2150, 3300].map((x) => x * (1 + rand() * .12)); return this.make(.16, (d, r) => { for (let i = 0; i < d.length; i++) { const t = i / r; let s = rand() * .5 * Math.exp(-t * 130); f.forEach((h, k) => { s += Math.sin(6.283 * h * t + k) * [.5, .42, .3, .2, .1][k] * Math.exp(-t * (34 + k * 17)); }); d[i] = s * clamp(t * 1500) * clamp((.16 - t) * 60); } });
  }
  play(buf, t, gain, rate = 1, to = this.near, echo = 0) { const s = this.ctx.createBufferSource(), g = this.g(gain, to); s.buffer = buf; s.playbackRate.value = rate; s.connect(g); if (echo) { const e = this.g(echo, this.echo); g.connect(e); } s.start(t); return s; }

  get running() { return this.startAt !== null; }
  start(at = this.ctx.currentTime) {           // starter motor, first firings, then idle
    if (this.running) return; this.startAt = at + .05; const e = this.cfg.engine, t = this.startAt, c = this.ctx, o = c.createOscillator(), g = this.g(0, this.near); o.type = 'sawtooth'; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 640; f.Q.value = 1.2; o.connect(f); f.connect(g);
    o.frequency.setValueAtTime(90, t); o.frequency.linearRampToValueAtTime(330, t + .16); for (let k = 0; k < 5; k++) o.frequency.linearRampToValueAtTime(k % 2 ? 350 : 285, t + .2 + k * .08); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.24, t + .05); g.gain.setValueAtTime(.24, t + e.crank); g.gain.linearRampToValueAtTime(0, t + e.crank + .12); o.start(t); o.stop(t + e.crank + .2);
  }
  // call every frame: distance (m), speed (km/h), pull = -1 (braking) .. 1 (full power)
  update(distance, speed, pull = 0) {
    const { ctx, cfg } = this, now = ctx.currentTime, e = cfg.engine, d = cfg.drive, a = Math.abs(speed), k = a / 70, to = (p, x, s = .1) => p.setTargetAtTime(x, now, s);
    let rpm = 0, level = 0; const p = clamp(pull);
    if (this.running) {
      const t = now - this.startAt - e.crank;
      if (t > 0) { const idle = e.idleRpm + (e.flareRpm - e.idleRpm) * Math.exp(-t / e.settle) * clamp(t * 6); rpm = Math.max(idle, a > .3 ? Math.min(e.maxRpm, e.idleRpm + (d.cruiseRpm - e.idleRpm + (d.topRpm - d.cruiseRpm) * k) * clamp(a / 6) + d.pullRpm * p) : idle + 260 * p); level = clamp(t * 9); }
      else if (now > this.startAt) { rpm = 260; level = .35; }
    }
    this.rpm = rpm; const rev = rpm / e.idleRpm, load = clamp((rev - 1) / 1.2) * .5 + p * .5;
    to(this.engine.gain, e.level * level * (.8 + .5 * load), .05); if (rpm) { to(this.loop.playbackRate, rev, .06); to(this.pulse.playbackRate, rev, .06); }
    to(this.tone.frequency, 620 + 900 * load); to(this.air.gain, .42 + .9 * load); to(this.whine.frequency, 900 + rpm * 1.15, .15); to(this.whineGain.gain, d.whine * level * clamp((rev - 1.1) * 1.4));
    to(this.tracks.gain, cfg.tracks.level * Math.pow(clamp(k), .75)); to(this.trackTone.frequency, 500 + 5200 * clamp(k * 1.4));
    // individual links: heard one by one when slow, blending into a rattle when fast
    const pitch = .158, pos = distance / pitch, v = speed / 3.6, dir = Math.sign(v), va = Math.abs(v);
    if (va < .15) { this.next = null; return; }
    const every = va > 6 ? 3 : va > 3 ? 2 : 1; if (this.next === null || Math.abs(this.next - pos) > 12 || (this.next - pos) * dir < -1) this.next = dir > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
    for (let i = 0; i < 24; i++) { const wait = (this.next - pos) * dir * pitch / va; if (wait > Math.max(.12, this.look || 0)) break; this.play(this.clanks[Math.floor(Math.random() * 6)], now + Math.max(.004, wait + Math.random() * .012), cfg.tracks.clank * (.25 + Math.random() * .75) * clamp(.35 + va / 6) * (1 - .5 * clamp(k)), .8 + Math.random() * .35); this.next += dir * every; }
  }
  place(camera, source) {   // distance and left/right from the camera
    const d = source.clone().sub(camera.position), L = d.length(), e = camera.matrixWorld.elements, side = (d.x * e[0] + d.y * e[1] + d.z * e[2]) / Math.max(L, .01), now = this.ctx.currentTime;
    this.near.gain.setTargetAtTime(clamp(11 / (L + 2), .2, 1.1), now, .1); this.pan.pan.setTargetAtTime(clamp(side, -1, 1) * .6, now, .1);
  }
  turn(rate) { const now = this.ctx.currentTime, a = clamp(Math.abs(rate)); this.servoGain.gain.setTargetAtTime(this.cfg.turret.level * clamp(a * 6) * (.5 + .5 * a), now, .05); this.servo.frequency.setTargetAtTime(150 + 210 * a, now, .07); }     // rate 0..1
  impact(metres, target, at = this.ctx.currentTime) {      // heard after the sound has travelled
    const c = this.cfg.impact; this.thud ??= this.make(1.6, (d, r) => { let l1 = 0, l2 = 0, ph = 0; for (let i = 0; i < d.length; i++) { const t = i / r, w = rand(); l1 += (w - l1) * .10; l2 += (w - l2) * .02; ph += (38 + 40 * Math.exp(-t * 14)) / r; d[i] = Math.tanh((l1 * 2.6 * Math.exp(-t / .09) + l2 * 5 * Math.exp(-t / .34) + Math.sin(6.283 * ph) * .7 * Math.exp(-t / .15) + (t > .25 ? w * .05 * (Math.random() < .02 ? 6 : 0) * Math.exp(-(t - .25) * 3) : 0)) * 1.4 * clamp(t * 400)) * clamp((1.6 - t) * 4); } });
    const t = at + metres / 340, v = c.level * clamp(34 / (metres + 14), .12, 1); this.play(this.thud, t, v, target ? 1.25 : 1, this.near, 1.1); if (target) this.play(this.clanks[2], t, v * .8, .7);
  }
  fire(at = this.ctx.currentTime) {
    const c = this.cfg.gun; this.shot ??= this.make(2.2, (d, r) => {          // sharp crack, heavy body, rolling tail
      let l1 = 0, l2 = 0, l3 = 0, ph = 0; for (let i = 0; i < d.length; i++) { const t = i / r, w = rand(), rise = clamp(t / c.attack); l1 += (w - l1) * .42; l2 += (l1 - l2) * .16; l3 += (w - l3) * .022; ph += (34 + 74 * Math.exp(-t * 17)) / r;
        const crack = l1 * 1.5 * Math.exp(-t / .028), body = l2 * 2.6 * Math.exp(-t / c.blast), tail = (l3 * 6 + l2 * 1.0) * Math.exp(-t / c.tail) * clamp(t * 14), low = Math.sin(6.283 * ph) * c.low * Math.exp(-t / .20); d[i] = Math.tanh((crack + body + tail + low) * 1.5 * rise) * clamp((2.2 - t) * 4); } });
    this.play(this.shot, at, c.level, .97 + Math.random() * .06, this.near, 1.5); this.duck.gain.cancelScheduledValues(at); this.duck.gain.setValueAtTime(.25, at); this.duck.gain.setTargetAtTime(1, at + .35, .35);
    [[1.0, .30, .55], [1.9, .22, .7], [c.reload - .25, .42, .42], [c.reload - .1, .30, .6]].forEach(([t, v, rate]) => this.play(this.clanks[Math.floor(t * 3) % 6], at + t, v, rate));    // loader, heard through the armour
  }
}
