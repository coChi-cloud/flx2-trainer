// Um deck: toca um AudioBuffer com tempo variável, CUE estilo Pioneer, jog, hot cues e loops.
// Sem master tempo (keylock) na Fase 1: mudar o tempo muda também o tom, como no vinil.

import { PadFx } from './padfx.js';
import { Scratch } from './scratch.js';
import { bus } from '../events.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Deck {
  constructor(engine, n) {
    this.engine = engine;
    this.n = n;
    const ctx = engine.ctx;
    this.ctx = ctx;
    this.buffer = null;
    this.meta = null;
    this.playing = false;
    this.anchorPos = 0;
    this.anchorTime = 0;
    this.baseRate = 1;
    this.drift = 0; // desvio de velocidade imposto por um treino (ex.: "Segura a deriva")
    this.bend = 0;
    this.cuePoint = 0;
    this.cueHeld = false;
    this.cuePreview = false;
    this.syncOn = false;
    this.syncUsed = false;
    this.hotcues = new Array(8).fill(null);
    this.loop = null; // { start, end, beats }
    this.source = null;

    // cadeia: fonte -> EQ (3 bandas) -> filtro (LP + HP) -> fader -> saída
    this.input = ctx.createGain();
    this.low = ctx.createBiquadFilter();
    this.low.type = 'lowshelf';
    this.low.frequency.value = 220;
    this.mid = ctx.createBiquadFilter();
    this.mid.type = 'peaking';
    this.mid.frequency.value = 1000;
    this.mid.Q.value = 0.7;
    this.high = ctx.createBiquadFilter();
    this.high.type = 'highshelf';
    this.high.frequency.value = 3000;
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 20000;
    this.lp.Q.value = 0.9;
    this.hp = ctx.createBiquadFilter();
    this.hp.type = 'highpass';
    this.hp.frequency.value = 10;
    this.hp.Q.value = 0.9;
    this.fader = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.output = ctx.createGain();
    this.input.connect(this.low).connect(this.mid).connect(this.high).connect(this.lp).connect(this.hp).connect(this.fader);
    // Pad FX entre o fader e a saída (ver padfx.js)
    this.padFx = new PadFx(this);
    this.padFx.wire(this.fader, this.output);
    this.scratch = new Scratch(this);
    this.fader.connect(this.analyser);
    this.levelBuf = new Float32Array(this.analyser.fftSize);
    this.eqValues = { hi: 0.5, mid: 0.5, low: 0.5 };
    this.faderValue = 0.8;
    this.filterValue = 0.5;
    this.tempoValue = 0.5;
  }

  load(buffer, meta) {
    this.padFx?.releaseAll();
    this.scratch?.cancel();
    bus.emit('deck-loaded', this.n);
    this.stopSource();
    this.buffer = buffer;
    this.meta = { firstBeatSec: 0, ...meta };
    this.playing = false;
    this.anchorPos = Math.max(0, this.meta.firstBeatSec || 0);
    this.cuePoint = this.anchorPos;
    this.hotcues.fill(null);
    this.loop = null;
    this.drift = 0;
    this.syncOn = false;
    this.syncUsed = false;
    this.engine.onDeckChange?.(this);
  }

  get loaded() {
    return !!this.buffer;
  }

  get duration() {
    return this.buffer ? this.buffer.duration : 0;
  }

  get rate() {
    return this.baseRate * (1 + this.drift) * (1 + this.bend);
  }

  // BPM efetivo (tempo slider + deriva), sem o empurrão momentâneo do jog
  get bpm() {
    return this.meta?.bpm ? this.meta.bpm * this.baseRate * (1 + this.drift) : 0;
  }

  setDrift(d) {
    this.reanchor();
    this.drift = d;
    if (this.source) this.source.playbackRate.setValueAtTime(this.rate, this.ctx.currentTime);
  }

  get tempoPercent() {
    return (this.baseRate - 1) * 100;
  }

  // posição (s) no instante de contexto t
  positionAt(t = this.ctx.currentTime) {
    if (this.scratch?.active) return this.scratch.pos;
    if (!this.playing) return this.anchorPos;
    let p = this.anchorPos + (t - this.anchorTime) * this.rate;
    if (this.loop && p > this.loop.end) p = this.loop.start + ((p - this.loop.start) % (this.loop.end - this.loop.start));
    else if (this.meta?.loopTrack && this.duration) p = p % (this.meta.loopEnd || this.duration);
    return p;
  }

  position() {
    return this.positionAt(this.ctx.currentTime);
  }

  beatAt(pos) {
    if (!this.meta?.bpm) return 0;
    return (pos - (this.meta.firstBeatSec || 0)) / (60 / this.meta.bpm);
  }

  beatPosition(t) {
    return this.beatAt(this.positionAt(t));
  }

  /** Tempos contados do começo de uma frase (meta.phraseBeat = onde começa a primeira, a partir do "1"). */
  phrasePosition(t) {
    return this.beatPosition(t) - (this.meta?.phraseBeat || 0);
  }

  reanchor() {
    const now = this.ctx.currentTime;
    this.anchorPos = this.positionAt(now);
    this.anchorTime = now;
  }

  startSource(pos) {
    this.stopSource();
    if (!this.buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = this.rate;
    if (this.loop) {
      src.loop = true;
      src.loopStart = this.loop.start;
      src.loopEnd = this.loop.end;
    } else if (this.meta?.loopTrack) {
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = this.meta.loopEnd || this.buffer.duration;
    }
    src.connect(this.input);
    src.onended = () => {
      if (this.source === src) {
        this.playing = false;
        this.anchorPos = this.duration;
        this.source = null;
        this.engine.onDeckChange?.(this);
      }
    };
    const safePos = clamp(pos, 0, Math.max(0, this.buffer.duration - 0.01));
    src.start(this.ctx.currentTime, safePos);
    this.source = src;
    this.anchorPos = safePos;
    this.anchorTime = this.ctx.currentTime;
  }

  stopSource() {
    if (this.source) {
      const s = this.source;
      this.source = null;
      try {
        s.stop();
      } catch {
        /* já parado */
      }
      s.disconnect();
    }
  }

  play() {
    if (!this.buffer || this.playing) return;
    if (this.scratch?.active) {
      // PLAY com o dedo no prato: volta a tocar quando soltar
      this.scratch.wasPlaying = true;
      return;
    }
    if (this.anchorPos >= this.duration - 0.05) this.anchorPos = this.cuePoint;
    this.playing = true;
    this.startSource(this.anchorPos);
    this.engine.onDeckChange?.(this);
  }

  pause() {
    if (this.scratch?.active) this.scratch.wasPlaying = false;
    if (!this.playing) return;
    this.anchorPos = this.position();
    this.playing = false;
    this.stopSource();
    this.engine.onDeckChange?.(this);
  }

  togglePlay() {
    if (this.playing) {
      this.pause();
      this.cuePreview = false;
    } else {
      this.play();
      // PLAY durante a prévia do CUE: continua tocando ao soltar o CUE
      if (this.cueHeld) this.cuePreview = false;
    }
  }

  seek(pos) {
    pos = clamp(pos, 0, this.duration);
    if (this.playing) this.startSource(pos);
    else this.anchorPos = pos;
    this.engine.onDeckChange?.(this);
  }

  // CUE no estilo Pioneer
  cuePress() {
    if (!this.buffer) return;
    this.cueHeld = true;
    if (this.playing && !this.cuePreview) {
      this.pause();
      this.anchorPos = this.cuePoint;
      this.engine.onDeckChange?.(this);
      return;
    }
    if (!this.playing) {
      const pos = this.position();
      if (Math.abs(pos - this.cuePoint) > 0.005) this.cuePoint = this.quantize(pos);
      this.anchorPos = this.cuePoint;
      this.cuePreview = true;
      this.play();
    }
  }

  cueRelease() {
    this.cueHeld = false;
    if (this.cuePreview) {
      this.cuePreview = false;
      this.pause();
      this.anchorPos = this.cuePoint;
      this.engine.onDeckChange?.(this);
    }
  }

  quantize(pos) {
    if (!this.meta?.bpm) return pos;
    const bs = 60 / this.meta.bpm;
    const first = this.meta.firstBeatSec || 0;
    const b = Math.round((pos - first) / bs);
    const q = first + b * bs;
    return Math.abs(q - pos) < bs * 0.25 ? q : pos;
  }

  // Tempo: valor do slider (0 = em cima, 1 = embaixo)
  setTempoValue(v, { range = 8, downIsFaster = true } = {}) {
    this.tempoValue = v;
    const pct = (v - 0.5) * 2 * range * (downIsFaster ? 1 : -1);
    this.setBaseRate(1 + pct / 100);
    if (this.syncOn) this.syncOn = false;
  }

  setBaseRate(rate) {
    this.reanchor();
    this.baseRate = rate;
    if (this.source) this.source.playbackRate.setValueAtTime(this.rate, this.ctx.currentTime);
  }

  jog(delta) {
    if (!this.buffer) return;
    if (this.playing) {
      this.reanchor();
      this.bend = clamp(this.bend + delta * 0.003, -0.25, 0.25);
      this.source?.playbackRate.setValueAtTime(this.rate, this.ctx.currentTime);
    } else {
      this.anchorPos = clamp(this.anchorPos + delta * 0.004, 0, this.duration);
      this.engine.onDeckChange?.(this);
    }
  }

  // SHIFT + jog por cima: avança ou volta rápido (search)
  search(delta) {
    if (!this.buffer) return;
    this.seek(clamp(this.position() + delta * 0.12, 0, this.duration - 0.05));
  }

  tick(dt) {
    if (this.bend !== 0) {
      this.reanchor();
      const decay = Math.exp(-dt / 0.09);
      this.bend *= decay;
      if (Math.abs(this.bend) < 0.0005) this.bend = 0;
      this.source?.playbackRate.setValueAtTime(this.rate, this.ctx.currentTime);
    }
  }

  setEq(band, v) {
    this.eqValues[band] = v;
    const gain = v < 0.5 ? -26 * (1 - v / 0.5) : 6 * ((v - 0.5) / 0.5);
    const node = band === 'hi' ? this.high : band === 'mid' ? this.mid : this.low;
    node.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.01);
  }

  setFilter(v) {
    this.filterValue = v;
    const t = this.ctx.currentTime;
    const dead = 0.04;
    if (v < 0.5 - dead) {
      const k = (0.5 - dead - v) / (0.5 - dead); // 0..1
      this.lp.frequency.setTargetAtTime(20000 * Math.pow(250 / 20000, k), t, 0.01);
      this.hp.frequency.setTargetAtTime(10, t, 0.01);
    } else if (v > 0.5 + dead) {
      const k = (v - 0.5 - dead) / (0.5 - dead);
      this.hp.frequency.setTargetAtTime(20 * Math.pow(6000 / 20, k), t, 0.01);
      this.lp.frequency.setTargetAtTime(20000, t, 0.01);
    } else {
      this.lp.frequency.setTargetAtTime(20000, t, 0.01);
      this.hp.frequency.setTargetAtTime(10, t, 0.01);
    }
  }

  setFader(v) {
    this.faderValue = v;
    this.fader.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.008);
  }

  // nível RMS (dBFS) depois do fader
  levelDb() {
    this.analyser.getFloatTimeDomainData(this.levelBuf);
    let sum = 0;
    for (let i = 0; i < this.levelBuf.length; i++) sum += this.levelBuf[i] * this.levelBuf[i];
    const rms = Math.sqrt(sum / this.levelBuf.length);
    return rms > 0 ? 20 * Math.log10(rms) : -100;
  }

  // BEAT SYNC: iguala o BPM e alinha a fase com o outro deck
  syncTo(other) {
    if (!this.buffer || !other?.buffer || !this.meta?.bpm || !other.meta?.bpm) return false;
    const targetBpm = other.bpm;
    this.setBaseRate(targetBpm / (this.meta.bpm * (1 + (this.drift || 0))));
    if (this.playing && other.playing) {
      const now = this.ctx.currentTime;
      const otherFrac = ((other.beatPosition(now) % 1) + 1) % 1;
      const myBeat = this.beatPosition(now);
      let target = Math.floor(myBeat) + otherFrac;
      if (target - myBeat > 0.5) target -= 1;
      if (myBeat - target > 0.5) target += 1;
      const pos = (this.meta.firstBeatSec || 0) + target * (60 / this.meta.bpm);
      this.startSource(pos);
    }
    this.syncOn = true;
    this.syncUsed = true;
    this.engine.onDeckChange?.(this);
    return true;
  }

  // Hot cues (modo Hot Cue): pad vazio marca, pad marcado salta
  hotcue(i, { shift = false } = {}) {
    if (!this.buffer) return;
    if (shift) {
      this.hotcues[i] = null;
    } else if (this.hotcues[i] === null) {
      this.hotcues[i] = this.quantize(this.position());
    } else {
      this.seek(this.hotcues[i]);
      if (!this.playing) this.play();
    }
    this.engine.onDeckChange?.(this);
  }

  // Beat loop: pads 1–8 = 1/4, 1/2, 1, 2, 4, 8, 16, 32 tempos
  beatLoop(i) {
    if (!this.buffer || !this.meta?.bpm) return;
    const sizes = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
    const beats = sizes[i];
    if (this.loop && this.loop.beats === beats) {
      this.exitLoop();
      return;
    }
    const bs = 60 / this.meta.bpm;
    const first = this.meta.firstBeatSec || 0;
    const pos = this.position();
    // quantize: apertou um pouquinho antes da batida (até 1/4 de tempo)? o loop começa nela
    const rel = (pos - first) / bs;
    const startBeat = rel - Math.floor(rel) > 0.75 ? Math.ceil(rel) : Math.floor(rel);
    const start = first + startBeat * bs;
    this.loop = { start, end: Math.min(this.duration, start + beats * bs), beats };
    if (this.playing) this.startSource(this.positionAt());
    this.engine.onDeckChange?.(this);
  }

  // Roll (Pad FX): repete um pedaço curto enquanto o pad está apertado
  rollStart(beats) {
    if (!this.buffer || !this.meta?.bpm) return;
    const bs = 60 / this.meta.bpm;
    const first = this.meta.firstBeatSec || 0;
    const pos = this.position();
    const start = first + Math.floor((pos - first) / (bs * beats)) * bs * beats;
    this.rollPrev = this.loop;
    this.loop = { start, end: Math.min(this.duration, start + beats * bs), beats, roll: true };
    if (this.playing) this.startSource(this.positionAt());
  }

  rollEnd(slipPos) {
    if (!this.loop?.roll) return;
    this.loop = this.rollPrev || null;
    this.rollPrev = null;
    if (this.playing) this.startSource(clamp(slipPos, 0, this.duration));
  }

  exitLoop() {
    if (!this.loop) return;
    const pos = this.position();
    this.loop = null;
    if (this.playing) this.startSource(pos);
    this.engine.onDeckChange?.(this);
  }
}
