// Scratch pelo topo do jog (modo Vinyl): tocar no topo segura o "prato" (a música para), girar
// move a música para a frente ou para trás e soltar volta a tocar de onde o prato está.
//
// Como o AudioBufferSourceNode não toca de trás para a frente, o som sai em "grãos" curtos:
// para a frente, direto do buffer da faixa; para trás, de uma janela de ~3 s invertida, refeita
// quando o prato sai dela. Cada grão tem rampas curtas para não estalar.

const GRAIN = 0.025; // s de contexto por grão
const MAX_RATE = 4; // velocidade máxima do prato (4x)

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Scratch {
  /** @param {import('./deck.js').Deck} deck */
  constructor(deck) {
    this.deck = deck;
    this.active = false;
    this.timer = null;
    this.win = null;
  }

  start() {
    const d = this.deck;
    if (!d.buffer || this.active) return;
    this.wasPlaying = d.playing;
    this.pos = d.position();
    this.target = this.pos;
    if (d.playing) {
      d.anchorPos = this.pos;
      d.playing = false;
      d.stopSource();
    }
    this.active = true;
    this.next = 0;
    this.timer = setInterval(() => this.step(), GRAIN * 1000);
    d.engine.onDeckChange?.(d);
  }

  /** @param {number} sec quanto o prato andou, em segundos de música (negativo = para trás) */
  move(sec) {
    if (!this.active) return;
    this.target = clamp(this.target + sec, 0, this.deck.duration - 0.02);
  }

  step() {
    const d = this.deck;
    const dist = this.target - this.pos;
    if (Math.abs(dist) < 0.0008) return; // prato parado: silêncio
    const moved = Math.sign(dist) * Math.min(Math.abs(dist), MAX_RATE * GRAIN);
    const rate = Math.max(0.05, Math.abs(moved) / GRAIN);
    const ctx = d.ctx;
    const t = Math.max(ctx.currentTime + 0.01, this.next);
    let buffer;
    let offset;
    if (moved > 0) {
      buffer = d.buffer;
      offset = this.pos;
    } else {
      this.ensureWindow(this.pos, Math.abs(moved));
      buffer = this.win.buffer;
      offset = this.win.b - this.pos; // posição dentro da janela invertida
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 0.002);
    g.gain.setValueAtTime(1, t + GRAIN - 0.002);
    g.gain.linearRampToValueAtTime(0, t + GRAIN);
    src.connect(g).connect(d.input);
    src.start(t, clamp(offset, 0, buffer.duration - 0.001), Math.abs(moved) + 0.002);
    src.stop(t + GRAIN + 0.005);
    this.next = t + GRAIN;
    this.pos = clamp(this.pos + moved, 0, d.duration - 0.02);
  }

  // janela invertida que cobre de (pos − 3 s) até (pos + 0,2 s)
  ensureWindow(pos, need) {
    if (this.win && pos - need >= this.win.a && pos <= this.win.b) return;
    const d = this.deck;
    const sr = d.buffer.sampleRate;
    const a = Math.max(0, pos - 3);
    const b = Math.min(d.duration, pos + 0.2);
    const i0 = Math.floor(a * sr);
    const i1 = Math.min(d.buffer.length, Math.ceil(b * sr));
    const n = Math.max(1, i1 - i0);
    const rev = d.ctx.createBuffer(d.buffer.numberOfChannels, n, sr);
    for (let ch = 0; ch < d.buffer.numberOfChannels; ch++) {
      const src = d.buffer.getChannelData(ch);
      const dst = rev.getChannelData(ch);
      for (let i = 0; i < n; i++) dst[i] = src[i1 - 1 - i];
    }
    this.win = { a: i0 / sr, b: i1 / sr, buffer: rev };
  }

  end() {
    if (!this.active) return;
    clearInterval(this.timer);
    this.timer = null;
    this.active = false;
    const d = this.deck;
    d.anchorPos = this.target;
    if (this.wasPlaying) d.play();
    else d.engine.onDeckChange?.(d);
  }

  cancel() {
    if (!this.active) return;
    clearInterval(this.timer);
    this.timer = null;
    this.active = false;
    this.deck.anchorPos = this.target;
  }
}
