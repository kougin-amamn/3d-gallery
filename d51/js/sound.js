// 機関車の音を Web Audio でその場で作る(音声ファイルなし)。値は data/sound.json(実物の録音・動画から測ったもの)
// 排気音は動輪1回転に4回、左右のクランクが端に来る位置で鳴らす
const TURN = Math.PI * 1.4, PHASE = 58 / 360;           // 動輪1回転の距離(m)、距離0での左クランクの角度
const db = (v) => 10 ** (v / 20), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

class Engine {
  constructor(ctx, cfg) {
    this.ctx = ctx; this.cfg = cfg; this.next = null; this.speed = 0; this.drain = 0; this.pumpAt = 0; this.live = null;
    const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }; this.g = g;
    this.out = g(cfg.volume); const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.attack.value = .004; limit.release.value = .18;
    this.pan = ctx.createStereoPanner(); this.near = g(1, this.pan); this.pan.connect(limit); limit.connect(this.out); this.out.connect(ctx.destination);
    const echo = ctx.createConvolver(); echo.buffer = this.hills(cfg.echo.seconds); this.echo = g(cfg.echo.level, echo); echo.connect(limit); this.bus = g(1, this.near); this.bus.connect(this.echo);

    this.white = this.noise(4); this.beats = Array.from({ length: cfg.exhaust.variants }, () => this.beat());
    const bed = (type, f, q, to) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(); s.buffer = this.white; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b); b.connect(to); s.start(0, Math.random() * 3); return b; };
    this.roll = g(0, this.near); this.rollLow = bed('lowpass', 140, .8, this.roll); const clat = g(.10, this.roll); bed('bandpass', 1100, .7, clat);
    this.hiss = g(0, this.near); bed('bandpass', 5200, .5, this.hiss); this.drainGain = g(0, this.near); bed('highpass', 2600, .4, this.drainGain);
    this.pumpBuffer = this.thump();
  }
  buffer(sec, fill, ch = 1) { const r = this.ctx.sampleRate, b = this.ctx.createBuffer(ch, Math.ceil(sec * r), r); for (let c = 0; c < ch; c++) fill(b.getChannelData(c), r); return b; }
  noise(sec) { return this.buffer(sec, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }); }
  hills(sec) {      // 線路ぎわの短い散乱と、山から遅れて返る鈍い響き
    return this.buffer(sec, (d, r) => { let l = 0; for (let i = 0; i < d.length; i++) { const t = i / r, k = .06 + .30 * Math.exp(-t * 1.6); l += (Math.random() * 2 - 1 - l) * k; d[i] = l * (t < .025 ? 0 : .5 * Math.exp(-t * 9) + .20 * Math.exp(-t * 1.7) * clamp((t - .08) * 6)); } }, 2);
  }
  beat() {          // 排気音1回分: 測った成分の形をした蒸気の破裂
    const e = this.cfg.exhaust, vary = (k = .1) => 1 + (Math.random() * 2 - 1) * k, a = e.attack * vary(), k = e.decay * vary();
    return this.buffer(.42, (d, r) => {
      const n = new Float32Array(d.length); for (let i = 0; i < n.length; i++) { const t = i / r; n[i] = (Math.random() * 2 - 1) * ((t < a ? Math.sin(t / a * Math.PI / 2) ** 2 : Math.exp(-(t - a) / k)) + (t > a ? .05 * Math.exp(-(t - a) / .13) : 0)); }
      for (const [f0, bw, gain] of e.voices) {
        const f = f0 * vary(.05), q = Math.exp(-Math.PI * bw / r), p = 2 * q * Math.cos(2 * Math.PI * f / r), s = -q * q, g = (1 - q) * gain * vary(.15); let y1 = 0, y2 = 0;
        for (let i = 0; i < d.length; i++) { const y = (n[i] - (n[i - 2] || 0)) * g + p * y1 + s * y2; y2 = y1; y1 = y; d[i] += y; }
      }
      for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i]) * clamp((.42 - i / r) * 25);
    });
  }
  thump() { return this.buffer(.24, (d, r) => { let l = 0; for (let i = 0; i < d.length; i++) { const t = i / r; l += ((Math.random() * 2 - 1) - l) * .16; d[i] = (Math.sin(2 * Math.PI * 92 * t) * .5 * Math.exp(-t * 34) + l * 1.1 * Math.exp(-t * 24)) * clamp(t * 400) * clamp((.24 - t) * 30); } }); }
  play(buf, t, gain, rate = 1, to = this.bus, cut) {
    const s = this.ctx.createBufferSource(), g = this.g(gain); s.buffer = buf; s.playbackRate.value = rate; s.connect(g); g.connect(to); s.start(t); if (cut) { g.gain.setValueAtTime(gain, t + cut * .55); g.gain.exponentialRampToValueAtTime(gain * .02 + 1e-5, t + cut * 1.5); s.stop(t + cut * 1.6); }
  }

  // 毎フレーム呼ぶ。distance=走った距離(m)、speed=km/h、pull=引く力(0 惰行 〜 1 力いっぱい)
  update(distance, speed, pull = .5) {
    const { ctx, cfg } = this, now = ctx.currentTime, v = speed / 3.6, a = Math.abs(v), to = (p, x, k = .12) => p.setTargetAtTime(x, now, k);
    const step = TURN / cfg.exhaust.beatsPerTurn, pos = (distance / TURN + PHASE) * cfg.exhaust.beatsPerTurn, dir = Math.sign(v);
    if (a > .05) {
      if (this.next === null || Math.abs(this.next - pos) > 6 || (this.next - pos) * dir < -1) this.next = dir > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
      const ahead = Math.max(.12, this.look || 0);
      for (let i = 0; i < 12; i++) {
        const wait = (this.next - pos) * dir * step / a; if (wait > ahead) break;
        const n = ((this.next % 4) + 4) % 4, gap = step / a, power = (.34 + .66 * clamp(pull)) * (1 - .38 * clamp((Math.abs(speed) - 20) / 65)) * clamp(.35 + Math.abs(speed) / 8);
        this.play(this.beats[Math.floor(Math.random() * this.beats.length)], now + Math.max(.005, wait), cfg.exhaust.level * cfg.exhaust.accents[n] * power * (.92 + Math.random() * .16), .92 + clamp(Math.abs(speed) / 85) * .22 + Math.random() * .05, this.bus, gap < .30 ? gap : 0);
        this.next += dir;
      }
    } else this.next = null;
    const k = Math.abs(speed) / 85; to(this.roll.gain, cfg.rolling.level * 3 * Math.pow(k, .8)); to(this.rollLow.frequency, 90 + 210 * k); to(this.hiss.gain, cfg.steam.level * (1 - .5 * clamp(k * 3)));
    this.drain = a > .05 && Math.abs(speed) < cfg.steam.drainBelow && pull > .45 ? 1 : 0; to(this.drainGain.gain, this.drain * cfg.steam.drain * (.55 + .45 * Math.abs(Math.sin(pos * Math.PI / 2))), .05);
    if (this.pumpAt < now) this.pumpAt = now + .05;                                        // 空気ポンプ: 止まっているとよく聞こえる
    while (this.pumpAt < now + Math.max(.12, this.look || 0)) { this.odd = !this.odd; this.play(this.pumpBuffer, this.pumpAt, cfg.pump.level * (this.odd ? 1 : .6) * (1 - clamp(k * 4)) + 1e-4, this.odd ? 1 : 1.18, this.near); this.pumpAt += cfg.pump.period * (this.odd ? .42 : .58) * 2 * (.98 + Math.random() * .04) / 1; }
  }
  // 聞こえる位置: カメラからの距離で大きさ、左右で定位を変える
  place(camera, source) {
    const d = source.clone().sub(camera.position), L = d.length(), e = camera.matrixWorld.elements, side = (d.x * e[0] + d.y * e[1] + d.z * e[2]) / Math.max(L, .01), now = this.ctx.currentTime;
    this.near.gain.setTargetAtTime(clamp(9 / (L + 2), .16, 1.15), now, .1); this.pan.pan.setTargetAtTime(clamp(side, -1, 1) * .7, now, .1);
  }
  whistleOn(at = this.ctx.currentTime) {
    if (this.live) return; const { ctx } = this, w = this.cfg.whistle, body = this.g(0, this.bus), nodes = []; body.gain.setValueAtTime(0, at);
    body.gain.linearRampToValueAtTime(w.level * .25, at + w.attack * .4); body.gain.linearRampToValueAtTime(w.level, at + w.attack); body.gain.setTargetAtTime(w.level * .86, at + w.attack, .8);
    const drift = ctx.createBufferSource(), dl = ctx.createBiquadFilter(); drift.buffer = this.white; drift.loop = true; dl.type = 'lowpass'; dl.frequency.value = 7; drift.connect(dl); drift.start(at); nodes.push(drift);
    w.chimes.forEach((c, i) => {
      const o = ctx.createOscillator(), g = this.g(0, body), late = i * .035 % .11, amp = db(c.db) * .42, wob = this.g(c.hz * .16, o.frequency), wa = this.g(amp * 4.5, g.gain);
      const im = new Float32Array([0, ...c.harmonics]), re = new Float32Array(im.length); for (let h = 2; h < im.length; h++) { const p = Math.sin(i * 7.1 + h * 3.3) * Math.PI; re[h] = im[h] * Math.sin(p); im[h] *= Math.cos(p); }
      o.setPeriodicWave(ctx.createPeriodicWave(re, im, { disableNormalization: true })); o.frequency.setValueAtTime(c.hz * w.glideFrom, at); o.frequency.setTargetAtTime(c.hz, at + .06 + late, w.glideTime / 3);
      g.gain.setValueAtTime(0, at); g.gain.setTargetAtTime(amp, at + late, .09); const delay = ctx.createDelay(1); delay.delayTime.value = .11 + i * .17; dl.connect(delay); delay.connect(wob); delay.connect(wa); o.connect(g); o.start(at); nodes.push(o);
    });
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = this.g(w.breath, body); n.buffer = this.white; n.loop = true; f.type = 'bandpass'; f.frequency.value = 2100; f.Q.value = .6; n.connect(f); f.connect(ng); ng.gain.setValueAtTime(w.breath * 4, at); ng.gain.setTargetAtTime(w.breath, at + .1, .12); n.start(at); nodes.push(n);
    this.live = { body, nodes, at };
  }
  whistleOff(at = this.ctx.currentTime) {
    if (!this.live) return; const { body, nodes, at: from } = this.live, t = Math.max(at, from + .25), w = this.cfg.whistle; this.live = null;
    body.gain.cancelScheduledValues(t); body.gain.setTargetAtTime(0, t, w.release / 2.5); nodes.forEach((n) => { n.frequency?.setTargetAtTime?.(n.frequency.value * .9, t + .03, .2); n.stop(t + .9); }); setTimeout(() => body.disconnect(), Math.max(0, t - this.ctx.currentTime + 1.2) * 1000 + 100);
  }
}

// 画面(main.js)から使う窓口
export class LocoSound {
  constructor(cfg, opt) { this.cfg = cfg; this.opt = opt; this.on = false; this.ctx = null; this.onWhistle = null; this.count = 0; this.joint = null; this.last = 0; this.pull = 0; }
  async start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) throw new Error('このブラウザは音の合成に対応していません');
      this.ctx = new AC(); this.engine = new Engine(this.ctx, this.cfg);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.on = true;
  }
  whistleStart() {
    if (!this.on) return null;
    this.whistleStop(this.h); this.engine.whistleOn(); const h = this.h = { t0: performance.now(), stopped: false };
    h.timer = setTimeout(() => this.whistleStop(h), this.cfg.whistle.maxSeconds * 1000); this.onWhistle?.(true); return h;
  }
  whistleStop(h) { if (!h || h.stopped) return; h.stopped = true; clearTimeout(h.timer); this.engine.whistleOff(); if (h === this.h) this.h = null; this.onWhistle?.(false); }
  whistle(sec) { const h = this.whistleStart(); if (h) setTimeout(() => this.whistleStop(h), sec * 1000); return h; }
  // レールの継ぎ目の「カタン」: 車輪ごとに時間をずらして鳴らす
  click(at, vol) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain();
    s.buffer = this.engine.white; f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 1.2; o.type = 'triangle'; o.frequency.value = 210;
    for (const [n, v, d] of [[g, vol, .05], [og, vol * .6, .08]]) { n.gain.setValueAtTime(1e-4, at); n.gain.exponentialRampToValueAtTime(v, at + .003); n.gain.exponentialRampToValueAtTime(1e-4, at + d); n.connect(this.engine.near); }
    s.connect(f).connect(g); o.connect(og); s.start(at, Math.random()); s.stop(at + .1); o.start(at); o.stop(at + .12);
  }
  // speed は m/s
  update(dt, speed, dist, camera) {
    const gain = dt > 0 ? (speed - this.last) / dt : 0; this.last = speed;
    this.pull += (Math.min(1, Math.max(0, .42 + gain * .45)) - this.pull) * Math.min(1, dt * 3);
    if (!this.on) { this.joint = null; return; }
    this.engine.update(dist, speed * 3.6, this.pull); this.engine.place(camera, this.opt.source);
    const J = this.cfg.railJoint, j = Math.floor(dist / J.length);
    if (this.joint !== null && j > this.joint && speed > 1) for (const x of this.opt.wheels) this.click(this.ctx.currentTime + .03 - x / speed, J.level * (.8 + Math.random() * .3));
    this.joint = j;
  }
  dispose() { this.ctx?.close(); }
}
