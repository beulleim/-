// 절차적 사운드 (WebAudio) — 외부 파일 없음
export class Sound {
  constructor() { this.ctx = null; }
  start() {
    if (this.ctx) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext; const ctx = (this.ctx = new C());
      this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(ctx.destination);
      // 물속 배경음
      const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let b = 0; for (let i = 0; i < len; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.12; d[i] = b; }
      for (let i = 0; i < 2000; i++) { const t = i / 2000; d[i] = d[i] * t + d[len - 2000 + i] * (1 - t); }
      this.noiseBuf = buf;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopEnd = (len - 2000) / ctx.sampleRate;
      this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 500;
      this.amb = ctx.createGain(); this.amb.gain.value = 0.5; src.connect(this.lp).connect(this.amb).connect(this.master); src.start();
      // 심해 드론
      this.drone = ctx.createGain(); this.drone.gain.value = 0; this.drone.connect(this.master);
      for (const f of [41, 43.5, 61.7]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(this.drone); o.start(); }
      // 긴장 드론
      this.tense = ctx.createGain(); this.tense.gain.value = 0; const tf = ctx.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 220; this.tense.connect(tf).connect(this.master);
      for (const f of [73.4, 77.8]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(this.tense); o.start(); }
    } catch (e) { this.ctx = null; }
  }
  mute(m) { if (this.ctx) this.master.gain.value = m ? 0 : 0.9; }
  setDepth(d, tense) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.lp.frequency.setTargetAtTime(Math.max(120, 520 - d * 0.8), t, 0.5);
    this.drone.gain.setTargetAtTime(Math.min(0.2, Math.max(0, (d - 120) / 2500)), t, 1);
    this.tense.gain.setTargetAtTime(tense ? 0.05 : 0, t, 0.6);
  }
  tone(f0, f1, dur, type = 'sine', vol = 0.2, delay = 0, lpf = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let n = o; if (lpf) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lpf; o.connect(f); n = f; }
    n.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, vol, f0, f1, delay = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay, s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    s.buffer = this.noiseBuf; s.playbackRate.value = 3; f.type = 'bandpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  fx(name, v = 1) {
    if (!this.ctx) return;
    try {
      switch (name) {
        case 'click': this.tone(600, 400, 0.06, 'square', 0.05); break;
        case 'scan': this.tone(900, 1400, 0.12, 'sine', 0.08); this.tone(1400, 1800, 0.12, 'sine', 0.06, 0.14); break;
        case 'discover': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.35, 'triangle', 0.14, i * 0.09)); break;
        case 'pickup': this.tone(880, 1760, 0.18, 'triangle', 0.14); this.tone(1320, 2640, 0.2, 'sine', 0.08, 0.08); break;
        case 'hit': this.tone(120, 35, 0.4, 'sine', 0.7); this.noise(0.3, 1.2, 900, 150); break;
        case 'heart': this.tone(62, 40, 0.14, 'sine', 0.55); this.tone(55, 36, 0.16, 'sine', 0.4, 0.2); break;
        case 'warn': this.tone(330, 330, 0.18, 'square', 0.06, 0, 900); this.tone(247, 247, 0.3, 'square', 0.06, 0.22, 900); break;
        case 'sting': this.tone(180, 520, 0.5, 'sawtooth', 0.14, 0, 1200); this.noise(0.5, 0.5, 300, 2400); break;
        case 'flash': this.noise(0.6, 1.2, 4000, 300); this.tone(1800, 200, 0.5, 'sine', 0.15); break;
        case 'bubble': for (let i = 0; i < 7; i++) this.tone(300 + Math.random() * 500, 900 + Math.random() * 700, 0.09, 'sine', 0.07, i * 0.07 + Math.random() * 0.04); break;
        case 'shoot': this.noise(0.18, 1.0, 2500, 400); this.tone(420, 90, 0.16, 'triangle', 0.3); break;
        case 'stab': this.tone(200, 60, 0.18, 'sine', 0.5); this.noise(0.22, 0.9, 700, 200); break;
        case 'sonic': this.tone(90, 900, 0.5, 'sawtooth', 0.3, 0, 1400); this.tone(60, 30, 0.7, 'sine', 0.6); this.noise(0.5, 0.8, 300, 3000); break;
        case 'chirp': for (let i = 0; i < 3; i++) this.tone(2200 + i * 300, 3600 + i * 200, 0.09, 'sine', 0.1, i * 0.11); break;
        case 'laser': this.tone(1800, 600, 0.12, 'sawtooth', 0.12, 0, 3000); break;
        case 'launch': this.noise(0.5, 0.9, 500, 120); this.tone(140, 60, 0.4, 'sine', 0.4); break;
        case 'boom': this.tone(90, 25, 0.8, 'sine', 0.8); this.noise(0.7, 1.4, 600, 80); break;
        case 'ping': this.tone(1250, 1230, 1.6, 'sine', 0.09); this.tone(1250, 1230, 1.2, 'sine', 0.03, 0.5); break;
        case 'creak': this.tone(90, 60, 0.7, 'sawtooth', 0.2, 0, 400); this.tone(140, 80, 0.4, 'square', 0.08, 0.3, 500); break;
        case 'roar': this.tone(70, 28, 3, 'sawtooth', 0.55 * v, 0, 260); this.tone(105, 38, 2.6, 'sawtooth', 0.35 * v, 0.1, 320); this.tone(46, 30, 3.2, 'sine', 0.6 * v); this.noise(2.4, 0.8 * v, 180, 60); break;
        case 'whale': { const f = 160 + Math.random() * 120; this.tone(f, f * 2.2, 1.6, 'sine', 0.09); this.tone(f * 2.2, f * 0.8, 2.2, 'sine', 0.09, 1.5); this.tone(f * 0.5, f * 0.55, 3, 'triangle', 0.06, 0.3); break; }
      }
    } catch (e) { /* 무시 */ }
  }
}
