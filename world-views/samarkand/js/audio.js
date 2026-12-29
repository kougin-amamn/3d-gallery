// 音はすべてその場で合成する(風・水音・足音・鳥・ゆっくり爪弾く持続音)。
export class Sound {
  constructor() { this.on = false; }
  start() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), m = this.master = c.createGain(); m.gain.value = 0; m.connect(c.destination);
    const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + .02 * w) / 1.02; d[i] = b * 3.2; }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; d[len - 4000 + i] = d[len - 4000 + i] * (1 - k) + d[i] * k * 1; }
    const noise = (type, f, q, g) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = c.createGain(); gn.gain.value = g; s.connect(fl).connect(gn).connect(m); s.start(0, Math.random() * 3); return { fl, gn, src: buf }; };
    this.wind = noise('bandpass', 320, .5, .16); this.air = noise('highpass', 1400, .3, .035);
    this.brook = noise('bandpass', 2300, .7, 0); this.lap = noise('lowpass', 520, .6, 0);
    // 弦をゆっくり順に鳴らす持続音(二弦の撥弦楽器風。A-E-A-D)
    this.str = c.createGain(); this.str.gain.value = .055; const lp = this.lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; this.str.connect(lp).connect(m); this.nextStr = c.currentTime + 1; this.k = 0;
    this.nextBird = c.currentTime + 4;
  }
  set(on) { this.on = on; if (on) this.start(); if (!this.ctx) return; this.ctx.resume(); this.master.gain.setTargetAtTime(on ? .9 : 0, this.ctx.currentTime, .4); }
  chirp() {
    const c = this.ctx, t = c.currentTime, p = c.createStereoPanner ? c.createStereoPanner() : null, g = c.createGain(); g.gain.value = .02; if (p) { p.pan.value = Math.random() * 2 - 1; g.connect(p).connect(this.master); } else g.connect(this.master);
    const n = 3 + Math.floor(Math.random() * 6), f = 2600 + Math.random() * 1600;
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), e = c.createGain(), s = t + i * (.09 + Math.random() * .05); o.frequency.setValueAtTime(f * (1 + Math.random() * .15), s); o.frequency.exponentialRampToValueAtTime(f * (.8 + Math.random() * .5), s + .06); e.gain.setValueAtTime(0, s); e.gain.linearRampToValueAtTime(1, s + .012); e.gain.exponentialRampToValueAtTime(.001, s + .075); o.connect(e).connect(g); o.start(s); o.stop(s + .1); }
  }
  pluck(f) {
    const c = this.ctx, t = c.currentTime, g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.5, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + 3.2); g.connect(this.str);
    for (let h = 1; h < 9; h++) { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = f * h * (1 + (Math.random() - .5) * .0012); a.gain.setValueAtTime(.05 / h, t); a.gain.linearRampToValueAtTime(.32 / h, t + .25 * h * .5); a.gain.exponentialRampToValueAtTime(.002, t + 2.8 - h * .2); o.connect(a).connect(g); o.start(t); o.stop(t + 3.4); }
  }
  step() {
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.lap.src; f.type = 'bandpass'; f.frequency.value = 420 + Math.random() * 260; f.Q.value = .8; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + .13); s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 3, .2);
  }
  // walk: 歩いた距離(m)、brook: 噴水や水路の近さ、lap: 川の近さ、birds: 鳥の多さ
  update(walk, brook, lap, birds) {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime;
    this.brook.gn.gain.setTargetAtTime(brook * .05, t, .6); this.lap.gn.gain.setTargetAtTime(lap * (.30 + .14 * Math.sin(t * .9)), t, .5);
    if (this.last !== undefined && Math.floor(walk / .72) !== Math.floor(this.last / .72)) this.step(); this.last = walk;
    if (t > this.nextStr) { this.pluck([110, 164.8, 220, 146.8][this.k++ % 4]); this.nextStr = t + (this.k % 4 ? 1.5 : 2.6); }
    if (t > this.nextBird) { if (Math.random() < birds) this.chirp(); this.nextBird = t + 2 + Math.random() * 6; }
  }
}
