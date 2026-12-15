// Sampler do app (modo Sampler dos pads). Como no rekordbox (manual, Mac/Windows): os pads do
// deck 1 tocam os slots 1 a 8 e os do deck 2 os slots 9 a 16; apertar de novo recomeça o som;
// SHIFT + pad para o som que está tocando.
// ⚠ Os sons são gerados pelo app. No rekordbox, cada slot toca o que você carregou nele.
import { bus } from '../events.js';

export const SAMPLER_SLOTS = [
  { slot: 1, nome: 'Bumbo', fn: kick },
  { slot: 2, nome: 'Palma', fn: clap },
  { slot: 3, nome: 'Caixa', fn: snare },
  { slot: 4, nome: 'Chimbal aberto', fn: openHat },
  { slot: 5, nome: 'Prato', fn: crash },
  { slot: 6, nome: 'Subida (riser)', fn: riser },
  { slot: 7, nome: 'Descida (downlifter)', fn: downlifter },
  { slot: 8, nome: 'Impacto', fn: impact },
  { slot: 9, nome: 'Tom grave', fn: (c, o) => tom(c, o, 90) },
  { slot: 10, nome: 'Tom agudo', fn: (c, o) => tom(c, o, 160) },
  { slot: 11, nome: 'Aro (rim)', fn: rim },
  { slot: 12, nome: 'Sino', fn: bell },
  { slot: 13, nome: 'Acorde (stab)', fn: stab },
  { slot: 14, nome: 'Baixo (stab)', fn: bassStab },
  { slot: 15, nome: 'Laser', fn: laser },
  { slot: 16, nome: 'Sirene', fn: siren },
];

export function slotFor(deck, pad) {
  return (deck - 1) * 8 + pad;
}

export class Sampler {
  constructor(engine) {
    this.engine = engine;
    this.out = engine.ctx.createGain();
    this.out.gain.value = 0.7;
    this.out.connect(engine.master);
    this.buffers = new Map();
    this.voices = new Map();
    this.preparing = null;
  }

  prepare() {
    if (!this.preparing) {
      const sr = this.engine.ctx.sampleRate;
      this.preparing = Promise.all(
        SAMPLER_SLOTS.map(async (s) => {
          this.buffers.set(s.slot, await render(sr, s.fn));
        }),
      ).catch((e) => console.warn('[sampler]', e));
    }
    return this.preparing;
  }

  async play(slot) {
    await this.prepare();
    const buf = this.buffers.get(slot);
    if (!buf) return;
    this.stop(slot);
    const src = this.engine.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.out);
    src.onended = () => {
      if (this.voices.get(slot) === src) {
        this.voices.delete(slot);
        bus.emit('sampler', { slot, playing: false });
      }
    };
    src.start();
    this.voices.set(slot, src);
    bus.emit('sampler', { slot, playing: true });
  }

  stop(slot) {
    const v = this.voices.get(slot);
    if (!v) return;
    this.voices.delete(slot);
    try {
      v.stop();
    } catch {
      /* já parou */
    }
    bus.emit('sampler', { slot, playing: false });
  }

  stopAll() {
    for (const slot of [...this.voices.keys()]) this.stop(slot);
  }

  isPlaying(slot) {
    return this.voices.has(slot);
  }
}

// ---------- síntese ----------
async function render(sr, fn) {
  const len = 3;
  const ctx = new OfflineAudioContext(2, Math.ceil(sr * len), sr);
  const out = ctx.createGain();
  out.gain.value = 0.8;
  out.connect(ctx.destination);
  const dur = fn(ctx, out) || len;
  const full = await ctx.startRendering();
  // corta o silêncio do fim
  const n = Math.min(full.length, Math.ceil(dur * sr));
  const buf = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
  for (let ch = 0; ch < 2; ch++) buf.copyToChannel(full.getChannelData(ch).subarray(0, n), ch);
  return buf;
}

function noise(ctx, secs) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * secs), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource();
  s.buffer = b;
  return s;
}

function env(ctx, node, peak, a, d, t0 = 0) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  node.connect(g);
  return g;
}

function kick(ctx, out) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(150, 0);
  o.frequency.exponentialRampToValueAtTime(45, 0.12);
  env(ctx, o, 1, 0.002, 0.45).connect(out);
  o.start(0);
  o.stop(0.5);
  return 0.5;
}

function clap(ctx, out) {
  const n = noise(ctx, 0.4);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1500;
  bp.Q.value = 1.2;
  n.connect(bp);
  for (const t of [0, 0.012, 0.024]) env(ctx, bp, 0.6, 0.001, 0.05, t).connect(out);
  env(ctx, bp, 0.5, 0.001, 0.25, 0.03).connect(out);
  n.start(0);
  return 0.4;
}

function snare(ctx, out) {
  const n = noise(ctx, 0.3);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1200;
  n.connect(hp);
  env(ctx, hp, 0.6, 0.001, 0.2).connect(out);
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(220, 0);
  o.frequency.exponentialRampToValueAtTime(160, 0.1);
  env(ctx, o, 0.5, 0.001, 0.12).connect(out);
  n.start(0);
  o.start(0);
  o.stop(0.3);
  return 0.3;
}

function openHat(ctx, out) {
  const n = noise(ctx, 0.6);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7000;
  n.connect(hp);
  env(ctx, hp, 0.5, 0.002, 0.45).connect(out);
  n.start(0);
  return 0.6;
}

function crash(ctx, out) {
  const n = noise(ctx, 2.6);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 4000;
  n.connect(hp);
  env(ctx, hp, 0.5, 0.003, 2.4).connect(out);
  n.start(0);
  return 2.6;
}

function riser(ctx, out) {
  const n = noise(ctx, 2.2);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 4;
  bp.frequency.setValueAtTime(300, 0);
  bp.frequency.exponentialRampToValueAtTime(9000, 2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.02, 0);
  g.gain.exponentialRampToValueAtTime(0.7, 2);
  g.gain.exponentialRampToValueAtTime(0.0001, 2.15);
  n.connect(bp).connect(g).connect(out);
  n.start(0);
  return 2.2;
}

function downlifter(ctx, out) {
  const n = noise(ctx, 2);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 3;
  bp.frequency.setValueAtTime(8000, 0);
  bp.frequency.exponentialRampToValueAtTime(200, 1.8);
  n.connect(bp);
  env(ctx, bp, 0.6, 0.01, 1.8).connect(out);
  n.start(0);
  return 2;
}

function impact(ctx, out) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(90, 0);
  o.frequency.exponentialRampToValueAtTime(30, 1.2);
  env(ctx, o, 1, 0.002, 1.3).connect(out);
  o.start(0);
  o.stop(1.5);
  crashTail(ctx, out);
  return 1.6;
}

function crashTail(ctx, out) {
  const n = noise(ctx, 1.5);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3000;
  n.connect(lp);
  env(ctx, lp, 0.35, 0.002, 1.2).connect(out);
  n.start(0);
}

function tom(ctx, out, f) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(f * 1.6, 0);
  o.frequency.exponentialRampToValueAtTime(f, 0.08);
  env(ctx, o, 0.8, 0.002, 0.4).connect(out);
  o.start(0);
  o.stop(0.5);
  return 0.5;
}

function rim(ctx, out) {
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.value = 1700;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1700;
  o.connect(bp);
  env(ctx, bp, 0.6, 0.001, 0.05).connect(out);
  o.start(0);
  o.stop(0.1);
  return 0.15;
}

function bell(ctx, out) {
  for (const [f, a] of [
    [800, 0.4],
    [1180, 0.3],
    [1630, 0.2],
  ]) {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    env(ctx, o, a, 0.002, 0.9).connect(out);
    o.start(0);
    o.stop(1);
  }
  return 1;
}

function stab(ctx, out) {
  // acorde de Lá menor (8A)
  for (const m of [57, 60, 64, 69]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3000, 0);
    lp.frequency.exponentialRampToValueAtTime(500, 0.4);
    o.connect(lp);
    env(ctx, lp, 0.18, 0.003, 0.45).connect(out);
    o.start(0);
    o.stop(0.6);
  }
  return 0.6;
}

function bassStab(ctx, out) {
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.value = 55;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1200, 0);
  lp.frequency.exponentialRampToValueAtTime(150, 0.35);
  o.connect(lp);
  env(ctx, lp, 0.7, 0.003, 0.5).connect(out);
  o.start(0);
  o.stop(0.6);
  return 0.6;
}

function laser(ctx, out) {
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.setValueAtTime(2500, 0);
  o.frequency.exponentialRampToValueAtTime(120, 0.35);
  env(ctx, o, 0.25, 0.002, 0.35).connect(out);
  o.start(0);
  o.stop(0.4);
  return 0.4;
}

function siren(ctx, out) {
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(600, 0);
  for (let i = 0; i < 4; i++) {
    o.frequency.linearRampToValueAtTime(1200, i * 0.5 + 0.25);
    o.frequency.linearRampToValueAtTime(600, i * 0.5 + 0.5);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.3, 0);
  g.gain.setValueAtTime(0.3, 1.9);
  g.gain.exponentialRampToValueAtTime(0.0001, 2);
  o.connect(g).connect(out);
  o.start(0);
  o.stop(2);
  return 2;
}
