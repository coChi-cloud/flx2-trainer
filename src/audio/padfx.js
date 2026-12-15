// Pad FX do app (modo Pad FX dos pads): efeitos segurando o pad, como nos Pad FX do rekordbox.
// ⚠ A lista abaixo é a do app. No rekordbox, o efeito de cada pad depende da versão e do banco
// de Pad FX escolhido: confira na tela do rekordbox antes de planejar.
//
// Ligação: fader -> gate (Trans) -> filtro FX (LP/HP) -> saída do deck, e um envio pós-fader
// para o echo, que volta direto na saída. Assim o eco continua soando depois que você abaixa o
// fader ou pausa a música (é o "echo out").

export const PAD_FX = [
  { pad: 1, id: 'echo-1/2', nome: 'Echo 1/2 tempo', tipo: 'echo', beats: 0.5 },
  { pad: 2, id: 'echo-1', nome: 'Echo 1 tempo', tipo: 'echo', beats: 1 },
  { pad: 3, id: 'echo-2', nome: 'Echo 2 tempos', tipo: 'echo', beats: 2 },
  { pad: 4, id: 'roll-1/4', nome: 'Roll 1/4 de tempo', tipo: 'roll', beats: 0.25 },
  { pad: 5, id: 'lpf', nome: 'Filtro passa-baixa (abafa)', tipo: 'lpf' },
  { pad: 6, id: 'hpf', nome: 'Filtro passa-alta (afina)', tipo: 'hpf' },
  { pad: 7, id: 'trans-1/4', nome: 'Trans 1/4 (corta em semicolcheias)', tipo: 'trans', beats: 0.25 },
  { pad: 8, id: 'trans-1/8', nome: 'Trans 1/8', tipo: 'trans', beats: 0.125 },
];

export class PadFx {
  /** @param {import('./deck.js').Deck} deck */
  constructor(deck) {
    this.deck = deck;
    const ctx = deck.ctx;
    this.ctx = ctx;
    this.gate = ctx.createGain();
    this.fxLp = ctx.createBiquadFilter();
    this.fxLp.type = 'lowpass';
    this.fxLp.frequency.value = 20000;
    this.fxHp = ctx.createBiquadFilter();
    this.fxHp.type = 'highpass';
    this.fxHp.frequency.value = 10;
    this.send = ctx.createGain();
    this.send.gain.value = 0;
    this.delay = ctx.createDelay(4);
    this.feedback = ctx.createGain();
    this.feedback.gain.value = 0.5;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.7;
    this.active = new Map(); // pad -> estado
    this.lastEchoAt = -Infinity; // ctx.currentTime do último echo ligado
    this.lfo = null;
  }

  /** Liga a cadeia entre o fader e a saída do deck. */
  wire(from, to) {
    from.connect(this.gate).connect(this.fxLp).connect(this.fxHp).connect(to);
    from.connect(this.send);
    this.send.connect(this.delay);
    this.delay.connect(this.feedback).connect(this.delay);
    this.delay.connect(this.wet).connect(to);
  }

  beatSec() {
    const bpm = this.deck.bpm || this.deck.meta?.bpm || 120;
    return 60 / bpm;
  }

  get echoOn() {
    return [...this.active.values()].some((a) => a.tipo === 'echo');
  }

  press(i) {
    const fx = PAD_FX[i];
    if (!fx || this.active.has(fx.pad)) return;
    const t = this.ctx.currentTime;
    const st = { tipo: fx.tipo };
    if (fx.tipo === 'echo') {
      this.delay.delayTime.setValueAtTime(Math.min(3.9, fx.beats * this.beatSec()), t);
      this.send.gain.setTargetAtTime(1, t, 0.005);
      this.lastEchoAt = t;
    } else if (fx.tipo === 'lpf') {
      this.fxLp.frequency.cancelScheduledValues(t);
      this.fxLp.frequency.setValueAtTime(this.fxLp.frequency.value, t);
      this.fxLp.frequency.exponentialRampToValueAtTime(350, t + 0.6);
    } else if (fx.tipo === 'hpf') {
      this.fxHp.frequency.cancelScheduledValues(t);
      this.fxHp.frequency.setValueAtTime(Math.max(10, this.fxHp.frequency.value), t);
      this.fxHp.frequency.exponentialRampToValueAtTime(1800, t + 0.6);
    } else if (fx.tipo === 'trans') {
      this.startGate(fx.beats);
    } else if (fx.tipo === 'roll') {
      st.slip = { pos: this.deck.position(), t };
      this.deck.rollStart(fx.beats);
    }
    this.active.set(fx.pad, st);
    this.deck.engine.onDeckChange?.(this.deck);
  }

  release(i) {
    const fx = PAD_FX[i];
    const st = fx && this.active.get(fx.pad);
    if (!st) return;
    this.active.delete(fx.pad);
    const t = this.ctx.currentTime;
    if (fx.tipo === 'echo') {
      if (!this.echoOn) this.send.gain.setTargetAtTime(0, t, 0.005); // o eco continua sumindo sozinho
    } else if (fx.tipo === 'lpf') {
      this.fxLp.frequency.cancelScheduledValues(t);
      this.fxLp.frequency.setValueAtTime(this.fxLp.frequency.value, t);
      this.fxLp.frequency.exponentialRampToValueAtTime(20000, t + 0.15);
    } else if (fx.tipo === 'hpf') {
      this.fxHp.frequency.cancelScheduledValues(t);
      this.fxHp.frequency.setValueAtTime(this.fxHp.frequency.value, t);
      this.fxHp.frequency.exponentialRampToValueAtTime(10, t + 0.15);
    } else if (fx.tipo === 'trans') {
      this.stopGate();
    } else if (fx.tipo === 'roll') {
      // "slip": volta para onde a música estaria se não tivesse repetido
      const elapsed = (t - st.slip.t) * (this.deck.rate || 1);
      this.deck.rollEnd(st.slip.pos + elapsed);
    }
    this.deck.engine.onDeckChange?.(this.deck);
  }

  releaseAll() {
    for (const pad of [...this.active.keys()]) this.release(pad - 1);
  }

  // Trans: liga e desliga o som em subdivisões da batida, alinhado à grade do deck
  startGate(beats) {
    this.stopGate();
    const ctx = this.ctx;
    const period = beats * this.beatSec();
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 1 / period;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    this.gate.gain.cancelScheduledValues(ctx.currentTime);
    this.gate.gain.value = 0.5;
    lfo.connect(depth).connect(this.gate.gain);
    // começa no próximo pedaço da grade
    const d = this.deck;
    let wait = 0;
    if (d.playing && d.meta?.bpm) {
      const b = d.beatPosition();
      const next = Math.ceil(b / beats) * beats;
      wait = ((next - b) * 60) / d.bpm;
    }
    lfo.start(ctx.currentTime + wait);
    this.lfo = { lfo, depth };
  }

  stopGate() {
    if (!this.lfo) return;
    try {
      this.lfo.lfo.stop();
    } catch {
      /* já parado */
    }
    this.lfo.lfo.disconnect();
    this.lfo.depth.disconnect();
    this.lfo = null;
    this.gate.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gate.gain.setValueAtTime(1, this.ctx.currentTime);
  }
}
