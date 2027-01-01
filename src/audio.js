/** Tiny procedural soundscape — everything is synthesized with WebAudio, no asset files needed. */
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOn = false;
    this._engine = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return this.ctx; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.75;
      this.master.connect(this.ctx.destination);
      // reusable noise buffer
      const len = this.ctx.sampleRate * 1.4;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = w * 0.6 + last * 2.2; }
      this.noiseBuf = buf;
    } catch (e) { this.ctx = null; }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.75, this.ctx.currentTime, 0.03);
  }

  tone(freq, dur = 0.12, { type = 'sine', vol = 0.14, delay = 0, slide = 0, dest = null } = {}) {
    const c = this.ensure(); if (!c) return;
    try {
      const t0 = c.currentTime + delay;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(dest || this.master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }

  noise(dur = 0.2, { vol = 0.16, freq = 900, q = 0.8, delay = 0, type = 'bandpass' } = {}) {
    const c = this.ensure(); if (!c) return;
    try {
      const t0 = c.currentTime + delay;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t0); src.stop(t0 + dur + 0.03);
    } catch (e) {}
  }

  click() { this.tone(660, 0.06, { type: 'triangle', vol: 0.08 }); this.tone(990, 0.05, { type: 'sine', vol: 0.05, delay: 0.035 }); }
  hover() { this.tone(880, 0.035, { type: 'sine', vol: 0.035 }); }
  select() { this.tone(520, 0.08, { type: 'triangle', vol: 0.09 }); this.tone(780, 0.1, { type: 'triangle', vol: 0.07, delay: 0.06 }); }
  deny() { this.tone(180, 0.16, { type: 'sawtooth', vol: 0.08, slide: -60 }); }
  buy() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.12, delay: i * 0.075 })); this.noise(0.25, { vol: 0.06, freq: 4200, type: 'highpass' }); }
  countdown(go = false) { if (go) { this.tone(880, 0.5, { type: 'square', vol: 0.11 }); this.tone(1320, 0.55, { type: 'triangle', vol: 0.1, delay: 0.02 }); } else { this.tone(440, 0.16, { type: 'square', vol: 0.1 }); } }
  crash(strength = 1) { this.noise(0.22, { vol: 0.16 * Math.min(1.4, strength), freq: 420, q: 0.6 }); this.tone(95, 0.22, { type: 'sine', vol: 0.16 * Math.min(1.2, strength), slide: -35 }); }
  boost() { this.noise(0.5, { vol: 0.11, freq: 2400, q: 0.5, type: 'bandpass' }); this.tone(260, 0.45, { type: 'sawtooth', vol: 0.06, slide: 520 }); }
  lap() { this.tone(784, 0.15, { type: 'triangle', vol: 0.1 }); this.tone(1047, 0.26, { type: 'triangle', vol: 0.11, delay: 0.12 }); }
  finish(place = 0) {
    const notes = place === 0 ? [523, 659, 784, 1047, 1319, 1568] : place < 3 ? [523, 659, 784, 1047] : [392, 494, 587];
    notes.forEach((f, i) => { this.tone(f, 0.34, { type: 'triangle', vol: 0.13, delay: i * 0.12 }); this.tone(f / 2, 0.34, { type: 'sine', vol: 0.07, delay: i * 0.12 }); });
  }

  startEngine() {
    const c = this.ensure(); if (!c || this._engine) { this.engineOn = true; return; }
    try {
      const out = c.createGain(); out.gain.value = 0.0001; out.connect(this.master);
      const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420; filt.Q.value = 1.4; filt.connect(out);
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 52;
      const g1 = c.createGain(); g1.gain.value = 0.55; o1.connect(g1); g1.connect(filt);
      const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 26;
      const g2 = c.createGain(); g2.gain.value = 0.35; o2.connect(g2); g2.connect(filt);
      const o3 = c.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 104;
      const g3 = c.createGain(); g3.gain.value = 0.18; o3.connect(g3); g3.connect(filt);
      o1.start(); o2.start(); o3.start();
      // tyre / gravel noise
      const ns = c.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1400; nf.Q.value = 0.7;
      const ng = c.createGain(); ng.gain.value = 0.0001;
      ns.connect(nf); nf.connect(ng); ng.connect(this.master); ns.start();
      this._engine = { out, filt, o1, o2, o3, ng, nf };
      this.engineOn = true;
    } catch (e) { this._engine = null; }
  }

  updateEngine({ speed01 = 0, throttle = 0, nitro = false, offroad = 0, braking = 0, active = true }) {
    const c = this.ctx, e = this._engine; if (!c || !e) return;
    try {
      const t = c.currentTime;
      const target = active ? 0.065 : 0.0001;
      const f = 46 + speed01 * 118 + throttle * 16 + (nitro ? 26 : 0);
      e.o1.frequency.setTargetAtTime(f, t, 0.06);
      e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.06);
      e.o3.frequency.setTargetAtTime(f * 2.01 + (nitro ? 30 : 0), t, 0.05);
      e.filt.frequency.setTargetAtTime(340 + speed01 * 1500 + throttle * 500 + (nitro ? 900 : 0), t, 0.08);
      e.out.gain.setTargetAtTime(active ? target * (0.7 + throttle * 0.45) : 0.0001, t, 0.09);
      const gravel = offroad * Math.min(1, speed01 * 2.2) * 0.1 + braking * Math.min(1, speed01 * 2) * 0.045;
      e.ng.gain.setTargetAtTime(active ? Math.max(0.0001, gravel) : 0.0001, t, 0.07);
      e.nf.frequency.setTargetAtTime(offroad > 0.1 ? 700 : 1900, t, 0.1);
    } catch (err) {}
  }

  stopEngine() {
    this.engineOn = false;
    const c = this.ctx, e = this._engine; if (!c || !e) return;
    try {
      e.out.gain.setTargetAtTime(0.0001, c.currentTime, 0.08);
      e.ng.gain.setTargetAtTime(0.0001, c.currentTime, 0.08);
    } catch (err) {}
  }
}
