// 水の音: Web Audio で合成する(「光の浅瀬」と同じ音)。音の素材ファイルは使わない
export function createSound() {
  let ctx = null, master = null, low = null, hiss = null, on = false, day = 1;

  function noiseBuffer(c, brown) {
    const len = c.sampleRate * 4, buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch); let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
      }
      // 継ぎ目をなめらかに
      for (let i = 0; i < 2000; i++) { const k = i / 2000; d[i] = d[i] * k + d[len - 2000 + i] * (1 - k); }
    }
    return buf;
  }
  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    // 低いこもった水の音
    const s1 = ctx.createBufferSource(); s1.buffer = noiseBuffer(ctx, true); s1.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 0.4;
    low = ctx.createGain(); low.gain.value = 0.55;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.18; lfo.connect(lfoG); lfoG.connect(low.gain); lfo.start();
    s1.connect(lp); lp.connect(low); low.connect(master); s1.start();
    // 水面のさざめき(ごく小さく)
    const s2 = ctx.createBufferSource(); s2.buffer = noiseBuffer(ctx, false); s2.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.6;
    hiss = ctx.createGain(); hiss.gain.value = 0.012;
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.13;
    const lfo2G = ctx.createGain(); lfo2G.gain.value = 0.006; lfo2.connect(lfo2G); lfo2G.connect(hiss.gain); lfo2.start();
    s2.connect(bp); bp.connect(hiss); hiss.connect(master); s2.start();
  }
  // 泡の「ぽこっ」: 小さい泡ほど高い音。遠いほど小さく
  function bubble(size, dist) {
    if (!on || !ctx) return;
    const t = ctx.currentTime, f = 500 + (0.016 - Math.min(size, 0.016)) * 60000 * (0.8 + Math.random() * 0.4);
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner?.();
    o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.06);
    const vol = 0.05 / (1 + dist * 0.25);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g);
    if (p) { p.pan.value = (Math.random() - 0.5) * 0.8; g.connect(p); p.connect(master); } else g.connect(master);
    o.start(t); o.stop(t + 0.14);
  }
  return {
    get on() { return on; },
    toggle() {
      if (!ctx) init();
      on = !on;
      if (on) ctx.resume();
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(on ? 0.7 : 0, t + 1.2);
      return on;
    },
    setDay(d) { day = d; if (hiss) hiss.gain.value = 0.004 + 0.012 * day; },
    bubble,
    dispose() { ctx?.close(); },
  };
}
