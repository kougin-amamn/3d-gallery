// Engine sound of either bike, made in the browser from measured values (data/<bike>/sound.json). No audio files.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), rand = () => Math.random() * 2 - 1;

export class BikeSound {
  constructor(ctx, cfg) {
    this.ctx = ctx; this.cfg = cfg; this.started = false; this.tick = false;
    const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }; this.g = g;
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.knee.value = 6; limit.ratio.value = 8; limit.attack.value = .003; limit.release.value = .14; limit.connect(g(cfg.volume, ctx.destination)); this.pan = ctx.createStereoPanner(); this.pan.connect(limit); this.near = g(1, this.pan); this.hall = null; this.wet = g(0, limit);
    this.white = this.make(4, (d) => { for (let i = 0; i < d.length; i++) d[i] = rand(); });
    // pulses = [place in the two-turn cycle, strength] of each cylinder: one loop of 32 engine cycles, played faster for higher revs
    const e = cfg.engine; this.engine = g(0, this.near); this.loop = ctx.createBufferSource(); this.loop.buffer = this.pulses(false); this.loop.loop = true; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = e.highpass; hp.Q.value = .8;
    this.body = g(1); this.loop.connect(this.body); e.pipe.forEach(([f, q, v]) => { const b = ctx.createBiquadFilter(), k = g(v, hp); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; this.body.connect(b); b.connect(k); }); this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.Q.value = .5; hp.connect(this.tone); this.tone.connect(this.engine); this.loop.start();
    this.air = g(0, this.engine); this.puff = g(.4, this.air); e.noise.forEach(([f, q, v]) => this.bed(f, q, v, this.puff)); this.gate = ctx.createBufferSource(); this.gate.buffer = this.pulses(true); this.gate.loop = true; this.gate.connect(g(e.puff, this.puff.gain)); this.gate.start();
    this.whine = ctx.createOscillator(); this.whine.type = 'triangle'; this.whineGain = g(0, this.near); this.whine.connect(this.whineGain); this.whine.start();
    this.sea = g(0, limit); cfg.sea?.bands.forEach(([f, q, v, sec]) => { const swell = g(.55, this.sea), o = ctx.createOscillator(); o.frequency.value = 1 / sec; o.connect(g(.45, swell.gain)); o.start(); this.bed(f, q, v, swell); });   // 波: 帯ごとに違う長さで寄せて返す
    this.road = g(0, this.near); cfg.road.bands.forEach(([f, q, v]) => this.bed(f, q, v, this.road)); this.thunk = this.knock([95, 210, 640, 1500], 26); this.click = this.knock([2100, 3400, 5200], 160);
  }
  make(sec, fill) { const r = this.ctx.sampleRate, b = this.ctx.createBuffer(1, Math.ceil(sec * r), r); fill(b.getChannelData(0), r); return b; }
  bed(f, q, v, to) { const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(); s.buffer = this.white; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; s.connect(b); b.connect(this.g(v, to)); s.start(0, Math.random() * 3); }
  pulses(gate) {
    const { idleRpm, pulses, jitter, wander } = this.cfg.engine, N = 32, cyc = 120 / idleRpm; return this.make(N * cyc, (d, r) => { const n = d.length; for (let c = 0; c < N; c++) for (const [ph, a] of pulses) { const at = Math.floor((c + ph + rand() * wander) / N * n), amp = a * (1 + rand() * jitter), len = Math.floor(r * (gate ? .03 : .02)); for (let i = 0; i < len; i++) { const t = i / r; d[(at + i + n) % n] += amp * (gate ? Math.exp(-t / .008) * clamp(t * 900) * 1.2 : Math.exp(-t / .0022) * clamp(t * 4000) - .40 * Math.exp(-t / .0055) * clamp(t * 1500)); } } });
  }
  knock(fs, k) { return this.make(.22, (d, r) => { for (let i = 0; i < d.length; i++) { const t = i / r; let s = rand() * .4 * Math.exp(-t * k * 5); fs.forEach((f, j) => { s += Math.sin(6.283 * f * t + j) * .5 / (j + 1) * Math.exp(-t * k * (1 + j * .7)); }); d[i] = s * clamp(t * 1500) * clamp((.22 - t) * 40); } }); }
  play(buf, t, v, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.connect(this.g(v, this.near)); s.start(t); }

  start(at = this.ctx.currentTime) {           // starter motor turning the engine over
    if (this.started) return; this.started = true; const c = this.ctx, s = this.cfg.starter, t = at + .02, o = c.createOscillator(), f = c.createBiquadFilter(), g = this.g(0, this.near), w = c.createOscillator(), wg = c.createGain(); o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1; o.connect(f); f.connect(g); o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(s.pitch, t + .12); w.frequency.value = s.compressions; wg.gain.value = 40; w.connect(wg); wg.connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(s.level, t + .04); g.gain.setValueAtTime(s.level, t + s.seconds); g.gain.linearRampToValueAtTime(0, t + s.seconds + .10); o.start(t); w.start(t); o.stop(t + s.seconds + .2); w.stop(t + s.seconds + .2); this.play(this.click, t, .3, .6);
  }
  update(speed, drive, blinking = false) {       // call every frame
    const now = this.ctx.currentTime, e = this.cfg.engine, to = (p, x, s = .04) => p.setTargetAtTime(x, now, s), rpm = drive.rpm, rev = clamp(rpm / e.idleRpm, .3, 9), k = clamp((rpm - e.idleRpm) / 8500), p = drive.load, a = Math.abs(speed);
    to(this.engine.gain, rpm > 250 ? e.level * (1 + e.revGain * Math.sqrt(k) + e.loadGain * p) : 0, .03); if (rpm > 250) { to(this.loop.playbackRate, rev); to(this.gate.playbackRate, rev); } to(this.tone.frequency, 1500 + 2400 * k + 1600 * p, .06); to(this.air.gain, 1 + e.airRev * k + .5 * p, .06); to(this.whine.frequency, 700 + rpm * .62); to(this.whineGain.gain, rpm > 250 ? e.whine * (.15 + k) : 0);
    if (this.cfg.sea) to(this.sea.gain, this.cfg.sea.level * (this.quiet ?? 1) / (1 + a / this.cfg.sea.fadeKmh), .4);
    to(this.road.gain, this.cfg.road.level * (a / 100) ** 1.6, .15); if (drive.shifted) this.play(this.thunk, now, this.cfg.shift, .95 + Math.random() * .1); if (blinking !== this.tick) { this.tick = blinking; this.play(this.click, now, this.cfg.relay, blinking ? 1 : .84); }
  }
  echo(k) {      // トンネルの中の響き(0..1)。石の壁で返る音を、減っていく雑音との畳み込みで作る
    if (k > 0 && !this.hall) { const c = this.ctx, n = Math.ceil(c.sampleRate * 2.4), b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let low = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, a = Math.min(.92, .25 + t * .9); low += (rand() - low) * (1 - a); d[i] = low * Math.exp(-t * 2.6) * clamp(t * 90); } } this.hall = c.createConvolver(); this.hall.buffer = b; this.near.connect(this.hall); this.hall.connect(this.wet); }
    this.wet.gain.setTargetAtTime(k * .9, this.ctx.currentTime, .25); if (this.cfg.sea) this.quiet = 1 - k * .92;
  }
  place(camera, source) { const d = source.clone().sub(camera.position), L = d.length(), e = camera.matrixWorld.elements, side = (d.x * e[0] + d.y * e[1] + d.z * e[2]) / Math.max(L, .01), now = this.ctx.currentTime; this.near.gain.setTargetAtTime(clamp(4.2 / (L + 1), .25, 1.3), now, .1); this.pan.pan.setTargetAtTime(clamp(side, -1, 1) * .55, now, .1); }
}
