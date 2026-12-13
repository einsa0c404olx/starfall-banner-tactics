// audio.js — all sound is synthesised WebAudio: sword clashes, bow shots,
// lightning, healing chimes, UI clicks and a slow ambient pad loop. No
// audio files, no network. Starts lazily on the first user gesture.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambientTimer = null;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbientPad();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.2, filterFreq = 1200, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  click() { this.tone(660, 0.07, 'triangle', 0.12, 520); }
  select() { this.tone(880, 0.09, 'triangle', 0.1, 990); }
  move() { this.noise(0.12, 0.05, 500); }
  swordHit() { this.noise(0.14, 0.22, 2600); this.tone(190, 0.16, 'square', 0.08, 90); }
  crit() {
    this.noise(0.22, 0.3, 3400);
    this.tone(1200, 0.25, 'sawtooth', 0.1, 300);
    this.tone(90, 0.3, 'sine', 0.28, 45);
  }
  miss() { this.noise(0.16, 0.1, 900); this.tone(420, 0.14, 'sine', 0.05, 260); }
  bowShot() { this.noise(0.1, 0.14, 1800); this.tone(980, 0.12, 'triangle', 0.06, 620); }
  lightning() {
    this.noise(0.3, 0.26, 4200);
    this.tone(1600, 0.28, 'sawtooth', 0.08, 140);
  }
  mortar() { this.tone(140, 0.35, 'sine', 0.3, 40); this.noise(0.3, 0.2, 300, 0.05); }
  heal() {
    this.tone(523, 0.35, 'sine', 0.1);
    this.tone(659, 0.35, 'sine', 0.1, null, 0.09);
    this.tone(784, 0.45, 'sine', 0.12, null, 0.18);
  }
  poison() { this.tone(300, 0.25, 'sine', 0.1, 170); this.noise(0.2, 0.06, 700); }
  death() { this.tone(220, 0.5, 'triangle', 0.16, 55); this.noise(0.35, 0.12, 600); }
  levelUp() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.12, null, i * 0.09));
  }
  banner() { this.tone(392, 0.4, 'triangle', 0.14); this.tone(587, 0.5, 'triangle', 0.12, null, 0.12); }
  victory() {
    [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.14, null, i * 0.13));
  }
  defeat() {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.13, null, i * 0.16));
  }

  // A slow two-chord pad under everything, quiet enough to forget.
  startAmbientPad() {
    if (!this.ctx || this.ambientTimer) return;
    const chords = [[196, 247, 294], [175, 220, 262], [147, 196, 247], [165, 208, 247]];
    let step = 0;
    const playChord = () => {
      if (!this.muted && this.ctx) {
        for (const freq of chords[step % chords.length]) {
          this.tone(freq, 4.6, 'sine', 0.028);
          this.tone(freq * 2, 4.6, 'sine', 0.008);
        }
      }
      step++;
    };
    playChord();
    this.ambientTimer = setInterval(playChord, 4400);
  }
}
