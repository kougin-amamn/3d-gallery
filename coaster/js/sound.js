// 音: すべて Web Audio で作る(音声ファイルは使わない)。
// 車輪の走る音・風・巻き上げのチェーン・ブレーキ・遠くの遊園地のざわめき。値は data/coaster.json の sound。
export function createSound(A) {
  let ctx = null, master, wheel, wheelF, wind, windF, brake, crowd, noiseBuf;
  let on = false, chainAcc = 0;

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.5 + b * 3; }   // 少し低めのノイズ
    const loop = () => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s; };
    // 車輪: 低いうなり
    wheelF = ctx.createBiquadFilter(); wheelF.type = 'lowpass'; wheelF.frequency.value = 200;
    wheel = ctx.createGain(); wheel.gain.value = 0;
    loop().connect(wheelF).connect(wheel).connect(master);
    // 風
    windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.Q.value = 0.6; windF.frequency.value = 500;
    wind = ctx.createGain(); wind.gain.value = 0;
    loop().connect(windF).connect(wind).connect(master);
    // ブレーキ: 高い摩擦音
    const bf = ctx.createBiquadFilter(); bf.type = 'highpass'; bf.frequency.value = 2600;
    brake = ctx.createGain(); brake.gain.value = 0;
    loop().connect(bf).connect(brake).connect(master);
    // 遠くのざわめき
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 420; cf.Q.value = 0.4;
    crowd = ctx.createGain(); crowd.gain.value = A.crowd;
    loop().connect(cf).connect(crowd).connect(master);
  }

  function click(level) {   // チェーンの「カタッ」
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 1.6;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = A.chainTone; f.Q.value = 3;
    const g = ctx.createGain(); const t = ctx.currentTime;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
    s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + 0.07);
  }

  const ease = (p, v) => p.setTargetAtTime(v, ctx.currentTime, 0.08);

  return {
    get on() { return on; },
    async setOn(v) {
      on = v;
      if (v && !ctx) init();
      if (!ctx) return;
      if (v && ctx.state === 'suspended') await ctx.resume();
      master.gain.setTargetAtTime(v ? A.volume : 0, ctx.currentTime, 0.2);
    },
    // v: 速さ(m/s)、tag: 区間、near: 聞こえ方(乗っていると 1、離れると小さく)、braking: ブレーキ中か
    update(dt, v, tag, near, braking) {
      if (!ctx || !on) return;
      ease(wheel.gain, Math.min(1, v / 22) * A.wheel * near);
      wheelF.frequency.setTargetAtTime(120 + v * 28, ctx.currentTime, 0.1);
      ease(wind.gain, Math.min(1, (v / 26) ** 2) * A.wind * (0.3 + near * 0.7));
      windF.frequency.setTargetAtTime(380 + v * 45, ctx.currentTime, 0.1);
      ease(brake.gain, braking ? A.brake * near : 0);
      if (tag === 'lift' && v > 0.5) {
        chainAcc += v * dt;
        while (chainAcc > A.chainPitch) { chainAcc -= A.chainPitch; click(A.chain * near); }
      }
    },
  };
}
