// 音はすべてその場で合成する(風・バーナー・鳥・静かな和音)。
export class Sound {
  constructor() { this.on = false; }
  start() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(), m = this.master = c.createGain(); m.gain.value = 0; m.connect(c.destination);
    const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + .02 * w) / 1.02; d[i] = b * 3.2; }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; d[len - 4000 + i] = d[len - 4000 + i] * (1 - k) + d[i] * k * 1; }
    const noise = (type, f, q, g) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = c.createGain(); gn.gain.value = g; s.connect(fl).connect(gn).connect(m); s.start(0, Math.random() * 3); return { fl, gn }; };
    this.wind = noise('bandpass', 320, .5, .16); this.air = noise('highpass', 1400, .3, .035);
    this.fireLow = noise('lowpass', 420, .6, 0); this.fireHi = noise('bandpass', 1700, .5, 0);
    // やわらかな持続和音(D-A-E-F#)
    const pad = this.pad = c.createGain(); pad.gain.value = .05; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; pad.connect(lp).connect(m);
    [73.4, 110, 146.8, 220, 329.6, 370].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.type = i < 3 ? 'triangle' : 'sine'; o.frequency.value = f; o.detune.value = i % 2 ? 4 : -4; g.gain.value = [.5, .4, .32, .22, .10, .08][i]; l.frequency.value = .031 + i * .017; lg.gain.value = g.gain.value * .7; l.connect(lg).connect(g.gain); o.connect(g).connect(pad); o.start(); l.start(); });
    this.nextBird = c.currentTime + 4;
  }
  set(on) { this.on = on; if (on) this.start(); if (!this.ctx) return; this.ctx.resume(); this.master.gain.setTargetAtTime(on ? .9 : 0, this.ctx.currentTime, .4); }
  chirp() {
    const c = this.ctx, t = c.currentTime, p = c.createStereoPanner ? c.createStereoPanner() : null, g = c.createGain(); g.gain.value = .02; if (p) { p.pan.value = Math.random() * 2 - 1; g.connect(p).connect(this.master); } else g.connect(this.master);
    const n = 3 + Math.floor(Math.random() * 6), f = 2600 + Math.random() * 1600;
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), e = c.createGain(), s = t + i * (.09 + Math.random() * .05); o.frequency.setValueAtTime(f * (1 + Math.random() * .15), s); o.frequency.exponentialRampToValueAtTime(f * (.8 + Math.random() * .5), s + .06); e.gain.setValueAtTime(0, s); e.gain.linearRampToValueAtTime(1, s + .012); e.gain.exponentialRampToValueAtTime(.001, s + .075); o.connect(e).connect(g); o.start(s); o.stop(s + .1); }
  }
  update(fire, clearance) {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime;
    this.fireLow.gn.gain.setTargetAtTime(fire * 1.5, t, .06); this.fireHi.gn.gain.setTargetAtTime(fire * .42, t, .05);
    this.wind.fl.frequency.setTargetAtTime(280 + 90 * Math.sin(t * .23) + 50 * Math.sin(t * .61), t, .5);
    if (t > this.nextBird) { if (clearance < 130 && fire < .1) this.chirp(); this.nextBird = t + 3 + Math.random() * 9; }
  }
}
