// エンジンの音(Web Audio で合成)。並列2気筒・180° クランク: 720° の間に 0° と 180° で爆発する(間隔が不ぞろい)。
// 1サイクル分の音を作って繰り返し、回転数は再生の速さで変える。
export function createEngineSound() {
  let ctx = null, src = null, gain = null, filt = null, baseRpm = 1300, on = false;
  function cycleBuffer() {
    const sr = ctx.sampleRate, cyc = 120 / baseRpm, n = Math.floor(sr * cyc), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const fire = [0, 0.25];   // サイクルの割合(180° / 720°)
    for (const f of fire) {
      const i0 = Math.floor(f * n);
      for (let i = 0; i < n; i++) {
        const t = ((i - i0 + n) % n) / sr, env = Math.exp(-t * 38);
        d[i] += env * (0.9 * Math.sin(2 * Math.PI * 62 * t) + 0.55 * (Math.random() * 2 - 1) * Math.exp(-t * 90));
      }
    }
    for (let i = 0; i < n; i++) d[i] += (Math.random() * 2 - 1) * 0.03;   // 機械の細かい音
    return buf;
  }
  return {
    get on() { return on; },
    async start(idleRpm) {
      baseRpm = idleRpm;
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume();
      if (on) return;
      on = true;
      gain = ctx.createGain(); gain.gain.value = 0;
      filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 700; filt.Q.value = 0.8;
      filt.connect(gain).connect(ctx.destination);
      // セルの音(0.6秒)
      const st = ctx.createOscillator(), sg = ctx.createGain(); st.type = 'square'; st.frequency.value = 38;
      sg.gain.setValueAtTime(0.05, ctx.currentTime); sg.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      st.connect(sg).connect(ctx.destination); st.start(); st.stop(ctx.currentTime + 0.62);
      src = ctx.createBufferSource(); src.buffer = cycleBuffer(); src.loop = true; src.playbackRate.value = 1.6;
      src.connect(filt); src.start(ctx.currentTime + 0.5);
      src.playbackRate.setTargetAtTime(1, ctx.currentTime + 0.7, 0.25);
      gain.gain.setTargetAtTime(0.32, ctx.currentTime + 0.5, 0.05);
    },
    stop() {
      if (!on) return; on = false;
      const g = gain, s = src;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.12); s.playbackRate.setTargetAtTime(0.4, ctx.currentTime, 0.3);
      setTimeout(() => { try { s.stop(); } catch { } g.disconnect(); }, 900);
    },
    setRpm(rpm) {
      if (!on || !src) return;
      const k = rpm / baseRpm;
      src.playbackRate.setTargetAtTime(k, ctx.currentTime, 0.1);
      filt.frequency.setTargetAtTime(600 + k * 260, ctx.currentTime, 0.1);
      gain.gain.setTargetAtTime(0.3 + Math.min(0.2, (k - 1) * 0.05), ctx.currentTime, 0.1);
    },
  };
}
