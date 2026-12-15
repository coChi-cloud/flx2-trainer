// Motor de áudio: dois decks, crossfader, limitador e medidores no master.
import { Deck } from './deck.js';
import { Sampler } from './sampler.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.decks = [];
    this.xfValue = 0.5;
    this.xfCurve = 'suave';
    this.listeners = new Set();
    this.raf = null;
    this.lastTick = 0;
  }

  get ready() {
    return !!this.ctx;
  }

  // Precisa ser chamado a partir de um gesto do usuário (política de autoplay)
  async ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this.build();
    }
    if (this.ctx.state === 'suspended') {
      // sem gesto do usuário o navegador mantém o áudio suspenso: não trava esperando
      await Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 250))]);
    }
    return this;
  }

  build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.12;
    this.masterAnalyser = ctx.createAnalyser();
    this.masterAnalyser.fftSize = 1024;
    this.masterBuf = new Float32Array(this.masterAnalyser.fftSize);
    this.xfGains = [ctx.createGain(), ctx.createGain()];
    this.decks = [new Deck(this, 1), new Deck(this, 2)];
    this.decks.forEach((d, i) => d.output.connect(this.xfGains[i]).connect(this.master));
    this.master.connect(this.limiter).connect(this.masterAnalyser).connect(ctx.destination);
    this.sampler = new Sampler(this);
    setTimeout(() => this.sampler.prepare(), 500); // gera os sons do sampler sem travar a abertura
    this.setCrossfader(this.xfValue);
    this.startTick();
  }

  deck(n) {
    return this.decks[n - 1];
  }

  onDeckChange(deck) {
    for (const fn of this.listeners) fn(deck);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setCrossfader(v, curve = this.xfCurve) {
    this.xfValue = v;
    this.xfCurve = curve;
    if (!this.ctx) return;
    let g1;
    let g2;
    if (curve === 'corte') {
      g1 = Math.min(1, Math.max(0, (1 - v) / 0.06));
      g2 = Math.min(1, Math.max(0, v / 0.06));
    } else {
      g1 = Math.cos((v * Math.PI) / 2);
      g2 = Math.sin((v * Math.PI) / 2);
    }
    const t = this.ctx.currentTime;
    this.xfGains[0].gain.setTargetAtTime(g1, t, 0.008);
    this.xfGains[1].gain.setTargetAtTime(g2, t, 0.008);
  }

  xfGain(n) {
    const v = this.xfValue;
    if (this.xfCurve === 'corte') return n === 1 ? Math.min(1, (1 - v) / 0.06) : Math.min(1, v / 0.06);
    return n === 1 ? Math.cos((v * Math.PI) / 2) : Math.sin((v * Math.PI) / 2);
  }

  // Ganho efetivo do deck n na saída (fader² x crossfader), 0..1
  audibility(n) {
    const d = this.deck(n);
    if (!d || !d.playing) return 0;
    return d.faderValue * d.faderValue * this.xfGain(n);
  }

  // Gravação do master (MediaRecorder). O arquivo fica só na memória do navegador.
  startRecording() {
    if (!this.ready || typeof MediaRecorder === 'undefined') return false;
    if (!this.recDest) {
      this.recDest = this.ctx.createMediaStreamDestination();
      this.masterAnalyser.connect(this.recDest);
    }
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    this.recChunks = [];
    this.recorder = new MediaRecorder(this.recDest.stream, mimeType ? { mimeType } : undefined);
    this.recorder.ondataavailable = (e) => e.data.size && this.recChunks.push(e.data);
    this.recorder.start(1000);
    this.recStartedAt = performance.now();
    return true;
  }

  stopRecording() {
    return new Promise((resolve) => {
      const r = this.recorder;
      if (!r || r.state === 'inactive') return resolve(null);
      r.onstop = () => resolve(new Blob(this.recChunks, { type: r.mimeType || 'audio/webm' }));
      r.stop();
      this.recorder = null;
    });
  }

  // MASTER LEVEL da lateral da FLX2 (0..1). ⚠ Se o hardware também atenuar a saída, o efeito soma.
  setMasterLevel(v) {
    if (!this.ready) return;
    const g = 0.9 * Math.pow(Math.min(1, Math.max(0, v)), 2);
    this.master.gain.setTargetAtTime(g, this.ctx.currentTime, 0.02);
  }

  masterPeakDb() {
    if (!this.ctx) return -100;
    this.masterAnalyser.getFloatTimeDomainData(this.masterBuf);
    let peak = 0;
    for (let i = 0; i < this.masterBuf.length; i++) peak = Math.max(peak, Math.abs(this.masterBuf[i]));
    return peak > 0 ? 20 * Math.log10(peak) : -100;
  }

  masterRmsDb() {
    if (!this.ctx) return -100;
    this.masterAnalyser.getFloatTimeDomainData(this.masterBuf);
    let sum = 0;
    for (let i = 0; i < this.masterBuf.length; i++) sum += this.masterBuf[i] ** 2;
    const rms = Math.sqrt(sum / this.masterBuf.length);
    return rms > 0 ? 20 * Math.log10(rms) : -100;
  }

  // Redução do limitador em dB (negativo quando está segurando o volume)
  limiterReduction() {
    if (!this.limiter) return 0;
    const r = this.limiter.reduction;
    return typeof r === 'number' ? r : r?.value || 0;
  }

  startTick() {
    const step = (now) => {
      const dt = this.lastTick ? (now - this.lastTick) / 1000 : 0.016;
      this.lastTick = now;
      for (const d of this.decks) d.tick(dt);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  pauseAll() {
    const wasPlaying = this.decks.filter((d) => d.playing).map((d) => d.n);
    this.decks.forEach((d) => d.pause());
    return wasPlaying;
  }

  stopAll() {
    this.sampler?.stopAll();
    for (const d of this.decks || []) {
      d.padFx?.releaseAll();
      d.scratch?.cancel();
    }
    for (const d of this.decks) {
      d.pause();
      d.stopSource();
    }
  }

  async setSink(deviceId) {
    if (this.ctx?.setSinkId) {
      await this.ctx.setSinkId(deviceId);
      return true;
    }
    return false;
  }
}

export const engine = new AudioEngine();
