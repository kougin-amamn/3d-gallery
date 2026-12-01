// 蒸気機関車の音を Web Audio で合成する(音声ファイルなし)
// 値はユーザー提供の D51 200 の走行動画を解析して決めた(data/d51.json の sound)
// ブラウザの決まりで、音はボタンを押したときに初めて鳴らせる

export class LocoSound {
  constructor(cfg, wheelXs) {
    this.cfg = cfg; this.on = false; this.ctx = null;
    this.wheelXs = wheelXs;           // レール継ぎ目の音を鳴らす車輪の位置(前から)
    this.lastBeat = null; this.lastJoint = null;
    this.pumpT = 0; this.wasRunning = false;
    this.onWhistle = null;            // 汽笛の開始・終了を知らせる(白い蒸気用)
    this.whistles = 0;
  }

  async start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('このブラウザは音の合成に対応していません');
      const ctx = this.ctx = new AC();
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.ratio.value = 5; this.comp.attack.value = 0.003;
      this.master = ctx.createGain(); this.master.gain.value = this.cfg.master;
      this.master.connect(this.comp).connect(ctx.destination);
      // 常に鳴る小さなシュー音(安全弁・漏れ)
      this.hiss = ctx.createGain(); this.hiss.gain.value = 0;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2800;
      this.noiseSrc(true).connect(hp).connect(this.hiss).connect(this.master);
      // 走行中の連続した轟音: 低域(〜200Hz)と中域(〜800Hz)。拍の間も鳴っている
      const R = this.cfg.roar;
      this.roar = ctx.createGain(); this.roar.gain.value = 0; this.roar.connect(this.master);
      const lo = ctx.createBiquadFilter(); lo.type = 'bandpass'; lo.frequency.value = 190; lo.Q.value = 0.9;
      const loG = ctx.createGain(); loG.gain.value = R.low;
      this.noiseSrc(true).connect(lo).connect(loG).connect(this.roar);
      const mid = ctx.createBiquadFilter(); mid.type = 'bandpass'; mid.frequency.value = 900; mid.Q.value = 0.6;
      const midG = ctx.createGain(); midG.gain.value = R.mid;
      this.noiseSrc(true).connect(mid).connect(midG).connect(this.roar);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.on = true;
    this.hiss.gain.setTargetAtTime(this.cfg.hiss, this.ctx.currentTime, 0.3);
  }
  stop() {
    this.on = false;
    if (this.ctx) { this.hiss.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1); this.roar.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1); this.ctx.suspend(); }
  }

  noiseSrc(loop) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    if (loop) s.start(0, Math.random() * 1.5);
    return s;
  }

  env(gainNode, t, peak, attack, decay) {
    const g = gainNode.gain; g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(peak, t + attack); g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  // 雑音を1回だけ鳴らす(フィルターを通して)
  burst(t, filters, peak, attack, decay) {
    const c = this.ctx, s = this.noiseSrc(false);
    let n = s; for (const [type, freq, q] of filters) { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q ?? 0.8; n = n.connect(f); }
    const g = c.createGain(); this.env(g, t, peak, attack, decay); n.connect(g).connect(this.master);
    s.start(t, Math.random()); s.stop(t + attack + decay + 0.05);
  }

  // ドラフト音: 低域中心の破裂が2段(約35ms 間隔)。中域と高域を少し重ね、低い胴鳴りを足す
  chuff(t, speed, accent) {
    const C = this.cfg.chuff;
    const vol = C.volume * (accent ? C.accent : 1) * (0.85 + Math.random() * 0.3);
    const dec = C.decay;
    for (const [dt, k] of [[0, 1], [0.035, 0.6]]) {
      this.burst(t + dt, [['bandpass', 190, 0.8]], vol * k * C.low, 0.008, dec * 1.3);
      this.burst(t + dt, [['bandpass', 800, 0.7]], vol * k * C.mid, 0.006, dec);
      this.burst(t + dt, [['highpass', 2500, 0.7]], vol * k * C.high, 0.004, dec * 0.7);
    }
    const c = this.ctx, o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    const og = c.createGain(); this.env(og, t, vol * C.thump, 0.006, 0.12);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.2);
  }

  // レール継ぎ目の「カタン」
  click(t, vol) {
    this.burst(t, [['bandpass', 1400, 1.2]], vol, 0.003, 0.05);
    const c = this.ctx, o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 210;
    const og = c.createGain(); this.env(og, t, vol * 0.6, 0.003, 0.08);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.12);
  }

  // 空気圧縮機の「ドッ」
  pump(t) {
    const c = this.ctx, v = this.cfg.pump;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = c.createGain(); this.env(g, t, v, 0.01, 0.16);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.25);
    this.burst(t, [['lowpass', 500, 0.7]], v * 0.5, 0.01, 0.2);
  }

  // ドレンを開いたときの「シューッ」
  blow(t, dur) {
    const c = this.ctx, s = this.noiseSrc(false);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(this.cfg.blow, t + 0.08);
    g.gain.setValueAtTime(this.cfg.blow, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(hp).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  // 汽笛: 録音から測った5つの音の和音。押している間鳴る
  // 立ち上がり0.15秒、鳴っている間に音程が少しずつ上がり、離すと少し下がって消える
  whistleStart() {
    if (!this.on) return null;
    const c = this.ctx, W = this.cfg.whistle, t = c.currentTime + 0.02;
    const out = c.createGain(); out.gain.value = W.volume; out.connect(this.master);
    const tone = c.createGain(); tone.gain.setValueAtTime(0.0001, t);
    tone.gain.exponentialRampToValueAtTime(1, t + W.attack); tone.connect(out);
    const lfo = c.createOscillator(); lfo.frequency.value = 4.2; lfo.start(t);
    const oscs = W.chimes.map(([f, amp]) => {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * W.startPitch, t); o.frequency.exponentialRampToValueAtTime(f, t + W.attack + 0.1);
      o.frequency.setTargetAtTime(f * W.drift, t + W.attack + 0.1, 1.0);   // ゆっくり上がる
      const lg = c.createGain(); lg.gain.value = f * 0.003; lfo.connect(lg).connect(o.frequency);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = f * W.bright; lp.Q.value = 1.2;
      const g = c.createGain(); g.gain.value = amp * 0.32;
      o.connect(lp).connect(g).connect(tone); o.start(t); return { o, f };
    });
    // 息: 中ほどの2音で共鳴させた雑音 + 高い擦れ音
    const mk = (type, f, q, peak, sustain) => {
      const s = this.noiseSrc(false); const bp = c.createBiquadFilter(); bp.type = type; bp.frequency.value = f; bp.Q.value = q;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.04);
      g.gain.exponentialRampToValueAtTime(sustain, t + 0.4); s.connect(bp).connect(g).connect(out); s.start(t, Math.random()); return { s, g };
    };
    const b1 = mk('bandpass', W.chimes[1][0], 6, W.breath * 3, W.breath), b2 = mk('bandpass', W.chimes[3][0], 6, W.breath * 2, W.breath * 0.7);
    const hs = mk('highpass', 3200, 0.7, W.hiss * 2, W.hiss);
    const air = mk('bandpass', 900, 0.45, W.air * 2, W.air);   // 音と音の間を埋める広い帯域の息
    const h = { oscs, tone, noises: [b1, b2, hs, air], lfo, stopped: false, t0: t };
    h.timer = setTimeout(() => this.whistleStop(h), W.maxLen * 1000);
    if (this.whistles++ === 0) this.onWhistle?.(true);
    return h;
  }
  whistleStop(h) {
    if (!h || h.stopped || !this.ctx) return;
    h.stopped = true; clearTimeout(h.timer);
    const c = this.ctx, W = this.cfg.whistle;
    const t = Math.max(c.currentTime + 0.01, h.t0 + 0.5); // 短すぎる吹鳴を避ける
    for (const { o, f } of h.oscs) { o.frequency.cancelScheduledValues(t); o.frequency.setTargetAtTime(f * W.endPitch, t, 0.15); o.stop(t + 1.0); }
    h.tone.gain.cancelScheduledValues(t); h.tone.gain.setTargetAtTime(0.0001, t, W.release);
    for (const { s, g } of h.noises) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t + 0.05, W.release * 1.5); s.stop(t + 1.3); }
    h.lfo.stop(t + 1.3);
    setTimeout(() => { if (--this.whistles === 0) this.onWhistle?.(false); }, Math.max(0, (t - c.currentTime) * 1000));
  }
  whistle(dur) { const h = this.whistleStart(); if (h) setTimeout(() => this.whistleStop(h), (dur ?? this.cfg.whistle.tap) * 1000); return h; }

  // 毎フレーム呼ぶ。phase は動輪の回転角、dist は走った距離(m)
  update(dt, running, speed, phase, dist) {
    if (!this.on || !this.ctx) { this.lastBeat = null; this.lastJoint = null; return; }
    const now = this.ctx.currentTime + 0.03;
    if (running && !this.wasRunning) { this.blow(now, 1.6); this.roar.gain.setTargetAtTime(this.cfg.roar.level, now, 0.6); }
    if (!running && this.wasRunning) { this.blow(now, 0.9); this.roar.gain.setTargetAtTime(0, now, 0.4); }
    this.wasRunning = running;
    if (running) {
      // 1回転に4回。4回目ごとと、ときどき強く
      const b = Math.floor(phase / (Math.PI / 2));
      if (this.lastBeat !== null && b > this.lastBeat) {
        for (let k = this.lastBeat + 1; k <= b; k++) this.chuff(now, speed, k % 4 === 0 || Math.random() < 0.08);
      }
      this.lastBeat = b;
      const J = this.cfg.railJoint, j = Math.floor(dist / J);
      if (this.lastJoint !== null && j > this.lastJoint && speed > 0.1) {
        for (const x of this.wheelXs) this.click(now + (-x) / speed, this.cfg.clickVolume * (0.8 + Math.random() * 0.3));
      }
      this.lastJoint = j;
    } else {
      this.lastBeat = null; this.lastJoint = null;
      this.pumpT -= dt;
      if (this.pumpT <= 0) { this.pump(now); this.pump(now + 0.32); this.pumpT = this.cfg.pumpInterval * (0.85 + Math.random() * 0.3); }
    }
  }

  dispose() { if (this.ctx) this.ctx.close(); }
}
