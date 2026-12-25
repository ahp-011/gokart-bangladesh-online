import type { Kart } from '@/sim/kart';

interface Voice { osc: OscillatorNode[]; gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode }

/** Every sound is synthesised, so there are no audio files to load. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engines: Voice[] = [];
  private squeal!: GainNode;
  private squealTone!: BiquadFilterNode;
  private rumble!: GainNode;
  private wind!: GainNode;
  private noise!: AudioBuffer;
  private lastHit = 0;

  /** Must be called from a click or key press, or the browser refuses to play anything. */
  start(volume: number) {
    if (!this.ctx) {
      try { this.build(); } catch { this.ctx = null; return; }
    }
    void this.ctx!.resume().catch(() => {});
    this.volume(volume);
  }

  private build() {
    const c = (this.ctx = new AudioContext());
    this.master = c.createGain();
    const limiter = c.createDynamicsCompressor();
    this.master.connect(limiter).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, freq: number, q: number) => {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      s.connect(f).connect(g).connect(this.master); s.start();
      return { f, g };
    };
    const sq = loop('bandpass', 1150, 9);
    this.squeal = sq.g; this.squealTone = sq.f;
    this.rumble = loop('lowpass', 130, 1).g;
    this.wind = loop('bandpass', 520, 0.4).g;
    // The player's engine, then the two nearest rivals.
    for (let i = 0; i < 3; i++) {
      const filter = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner(), shape = c.createWaveShaper();
      const curve = new Float32Array(257);
      for (let k = 0; k < 257; k++) curve[k] = Math.tanh((k / 128 - 1) * 2.4);
      shape.curve = curve; filter.type = 'lowpass'; filter.Q.value = 1.4; gain.gain.value = 0;
      const osc = ([['sawtooth', 0.5], ['square', 0.3], ['sawtooth', 0.22]] as const).map(([type, level], k) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = type; o.detune.value = (k - 1) * 9 + i * 5; g.gain.value = level;
        o.connect(g).connect(shape); o.start();
        return o;
      });
      shape.connect(filter).connect(gain).connect(pan).connect(this.master);
      this.engines.push({ osc, gain, filter, pan });
    }
  }

  volume(v: number) { if (this.ctx) this.master.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.05); }

  private engine(v: Voice, speed: number, top: number, load: number, level: number, pan: number) {
    const t = this.ctx!.currentTime, r = Math.min(1.1, Math.abs(speed) / top);
    // A kart has one gear and a slipping clutch: revs hold steady while pulling away, then climb.
    const f = 42 + 24 * load * (1 - r) + r * 118;
    v.osc[0].frequency.setTargetAtTime(f, t, 0.05);
    v.osc[1].frequency.setTargetAtTime(f / 2, t, 0.05);
    v.osc[2].frequency.setTargetAtTime(f * 2, t, 0.05);
    v.filter.frequency.setTargetAtTime(420 + r * 1700 + load * 900, t, 0.06);
    v.gain.gain.setTargetAtTime(level * (0.45 + 0.4 * load + 0.25 * r), t, 0.06);
    v.pan.pan.setTargetAtTime(pan, t, 0.05);
  }

  update(me: Kart, karts: Kart[], top: number, playing: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, on = playing ? 1 : 0;
    this.engine(this.engines[0], me.speed, top, me.throttle, 0.2 * on, 0);
    const near = karts.filter((k) => k !== me).map((k) => ({ k, d: Math.hypot(k.x - me.x, k.z - me.z) })).sort((a, b) => a.d - b.d);
    [0, 1].forEach((i) => {
      const { k, d } = near[i], side = (-(k.x - me.x) * Math.sin(me.heading) + (k.z - me.z) * Math.cos(me.heading)) / Math.max(d, 3);
      this.engine(this.engines[i + 1], k.speed, top, k.throttle, (0.15 * on) / (1 + (d / 7) ** 2), side * 0.8);
    });
    const slide = me.y > 0.05 ? 0 : Math.min(1, Math.max(0, Math.abs(me.slip) - 0.9) / 3.5) * (me.surface === 'sand' ? 0 : 1);
    this.squeal.gain.setTargetAtTime(slide * 0.5 * on, t, 0.05);
    this.squealTone.frequency.setTargetAtTime(950 + Math.abs(me.speed) * 14, t, 0.1);
    const rough = me.surface === 'sand' || me.surface === 'rough' ? 1 : me.surface === 'verge' ? 0.8 : 0.12;
    this.rumble.gain.setTargetAtTime(Math.min(1, Math.abs(me.speed) / 12) * rough * 0.9 * on, t, 0.05);
    this.wind.gain.setTargetAtTime((me.speed / 30) ** 2 * 0.12 * on, t, 0.1);
  }

  silence() {
    if (!this.ctx) return;
    for (const g of [this.squeal, this.rumble, this.wind, ...this.engines.map((e) => e.gain)]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
  }

  hit(strength: number) {
    if (!this.ctx || this.ctx.currentTime - this.lastHit < 0.12) return;
    const c = this.ctx, t = (this.lastHit = c.currentTime), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900 + strength * 130, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.25);
    g.gain.setValueAtTime(Math.min(1, strength / 9), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + 0.32);
  }

  beep(freq: number, length: number) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + length + 0.02);
  }

  close() { void this.ctx?.close().catch(() => {}); this.ctx = null; this.engines = []; }
}
