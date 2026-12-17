// Mede uma transição da música A (deck "from") para a B (deck "to") nas telas de nível:
// onde a B começou (frase da A, hot cue SAÍDA), BPM, LOW, troca de grave, subida do volume, fase...
// Quando a A sai da pista (com a B tocando), fecha a tentativa e chama onClose com os campos que
// src/scoring/niveis.js usa para dar a nota.
import { wrapPhase } from '../scoring/metrics.js';

export const AUDIBLE = 0.12; // ganho efetivo mínimo para "estar na pista" (igual ao modo livre)
const LOW_OPEN = 0.3;
const LOW_CLOSED = 0.15;

export class TransitionTracker {
  /**
   * @param {{engine:object, from:number, to:number, onStart?:(info:object)=>void, onClose:(t:object)=>void}} o
   */
  constructor({ engine, from = 1, to = 2, onStart = () => {}, onClose }) {
    Object.assign(this, { engine, from, to, onStart, onClose });
    this.reset();
    this.tempo0 = engine.ready ? engine.deck(to)?.tempoValue : undefined;
  }

  reset() {
    this.start = null; // { at, entradaFrase, entradaSaida, cue, jeito, bpmDif, kickSec }
    this.inPista = null; // instante em que a B entrou na pista
    this.samples = [];
    this.gravesJuntos = 0;
    this.semGrave = 0;
    this.trocaFrase = null;
    this.lowBEntrada = null;
    this.subidaTempos = null;
    this.bumboBFrase = null;
    this.quiet = 0;
    this.sync = false;
    this.tempo0 = undefined;
    this.tempoMovedAt = null;
    this.igualarSeg = null;
    this.lastBPlaying = false;
    this.lastBPos = null;
    this.lastLowB = null;
    this.closed = false;
    this.bpmDifEntrada = null;
    this.refFader = 0.8;
    this.rampFrom = null;
  }

  get A() {
    return this.engine.deck(this.from);
  }

  get B() {
    return this.engine.deck(this.to);
  }

  /** Posição da A em tempos, contada do hot cue SAÍDA (null se não houver). */
  saidaBeats(posA) {
    const A = this.A;
    const c = A.meta?.cues?.find((x) => x.num === 4 || /^SA[IÍ]DA$/i.test(x.nome));
    if (!c || !A.meta?.bpm) return null;
    return (posA - c.t) / (60 / A.meta.bpm);
  }

  tick(dt) {
    const e = this.engine;
    if (!e.ready || this.closed) return;
    const A = this.A;
    const B = this.B;
    if (!A.loaded || !B.loaded) return;
    const now = performance.now() / 1000;
    const ctxNow = e.ctx.currentTime;
    const aA = e.audibility(this.from);
    const aB = e.audibility(this.to);
    if (A.syncOn || B.syncOn || A.syncUsed || B.syncUsed) this.sync = true;

    // TEMPO da B: quando começou a mexer e quando o BPM ficou igual
    if (this.tempo0 === undefined) this.tempo0 = B.tempoValue;
    if (this.tempoMovedAt === null && Math.abs(B.tempoValue - this.tempo0) > 0.002) this.tempoMovedAt = now;
    if (this.tempoMovedAt !== null && this.igualarSeg === null && Math.abs(B.bpm - A.bpm) <= 0.1) this.igualarSeg = now - this.tempoMovedAt;

    // a B começou a tocar (PLAY, CUE, hot cue) ou saltou (hot cue com ela tocando)?
    const bPos = B.position();
    const expected = this.lastBPos === null ? bPos : this.lastBPos + dt * B.rate;
    const jumped = B.playing && this.lastBPlaying && Math.abs(bPos - expected) > 0.25;
    if (!this.inPista && ((B.playing && !this.lastBPlaying) || jumped)) {
      const posA = A.positionAt(ctxNow);
      const kickSec = B.meta?.firstKickSec ?? B.meta?.kickInSec ?? null;
      const beatB = 60 / (B.meta?.bpm || 120);
      const cue = B.hotcues.findIndex((h) => h !== null && Math.abs(h - bPos) < 0.06);
      this.start = {
        at: now,
        entradaFrase: A.playing ? A.phrasePosition(ctxNow) : null,
        entradaSaida: A.playing ? this.saidaBeats(posA) : null,
        cue: cue >= 0 ? cue : null,
        posB: bPos,
        kickSec,
        jeito: kickSec !== null && bPos < kickSec - beatB ? 2 : 1,
      };
      this.bumboBFrase = null;
      this.onStart(this.start);
    }
    // nível 4, jeito 2: quando o bumbo da B entra, onde está a frase da A?
    if (this.start?.jeito === 2 && this.bumboBFrase === null && B.playing && this.start.kickSec !== null && bPos >= this.start.kickSec && A.playing) {
      this.bumboBFrase = A.phrasePosition(ctxNow);
    }
    this.lastBPlaying = B.playing;
    this.lastBPos = bPos;

    const beatSec = 60 / (A.bpm || B.bpm || 120);
    // a B entrou na pista
    if (!this.inPista && B.playing && aB > AUDIBLE) {
      this.inPista = now;
      this.lowBEntrada = B.eqValues.low;
      this.bpmDifEntrada = B.bpm - A.bpm;
      if (!this.start) {
        // já estava tocando com o fader fechado: a entrada conta de agora
        this.start = { at: now, entradaFrase: A.playing ? A.phrasePosition(ctxNow) : null, entradaSaida: A.playing ? this.saidaBeats(A.positionAt(ctxNow)) : null, cue: null, posB: bPos, kickSec: null, jeito: 1 };
      }
    }
    // subida: do fader da B começar a abrir (com ela tocando) até chegar perto do fader da A
    if (this.start && B.playing && this.rampFrom === null && B.faderValue > 0.04) {
      this.rampFrom = now;
      this.refFader = Math.max(0.3, A.faderValue || 0.8);
    }
    if (this.rampFrom !== null && this.subidaTempos === null && B.faderValue >= 0.92 * this.refFader) this.subidaTempos = (now - this.rampFrom) / beatSec;

    const both = A.playing && B.playing && aA > AUDIBLE && aB > AUDIBLE;
    const lowA = A.eqValues.low;
    const lowB = B.eqValues.low;
    if (both) {
      const ph = wrapPhase(B.beatPosition(ctxNow) - A.beatPosition(ctxNow));
      this.samples.push({ dt, beatSec, bothAudible: true, bpmDiff: B.bpm - A.bpm, phaseMs: ph * beatSec * 1000, lowsOpen: lowA > LOW_OPEN && lowB > LOW_OPEN, limiterDb: e.limiterReduction() });
      const b = dt / beatSec;
      if (lowA > LOW_OPEN && lowB > LOW_OPEN) this.gravesJuntos += b;
      if (lowA < LOW_CLOSED && lowB < LOW_CLOSED) this.semGrave += b;
      // troca: o LOW da B abre (passa de 0,3) com a A ainda na pista
      if (this.trocaFrase === null && this.lastLowB !== null && this.lastLowB <= LOW_OPEN && lowB > LOW_OPEN) this.trocaFrase = A.phrasePosition(ctxNow);
    }
    this.lastLowB = lowB;

    // fim: a A saiu da pista e a B segue
    if (this.inPista && !(A.playing && aA > AUDIBLE) && B.playing && aB > AUDIBLE) {
      this.quiet += dt;
      if (this.quiet > 0.6) this.close();
    } else this.quiet = 0;
  }

  /** Dados da tentativa no formato de scoreNivel. */
  result() {
    return {
      samples: this.samples,
      sync: this.sync,
      entradaFrase: this.start?.entradaFrase ?? null,
      entradaSaida: this.start?.entradaSaida ?? null,
      bpmDifEntrada: this.bpmDifEntrada,
      igualarSeg: this.igualarSeg,
      lowBEntrada: this.lowBEntrada,
      gravesJuntos: this.gravesJuntos,
      semGrave: this.semGrave,
      trocaFrase: this.trocaFrase,
      subidaTempos: this.subidaTempos,
      jeito: this.start?.jeito ?? 1,
      bumboBFrase: this.bumboBFrase,
      cueB: this.start?.cue ?? null,
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.onClose(this.result());
  }
}
