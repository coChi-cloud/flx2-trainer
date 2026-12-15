// Forma de onda com a grade por cima, no estilo do rekordbox: a agulha fica parada no meio
// e a música passa. Usada no treino "Grade certa" e na biblioteca de faixas próprias.
import { peaks } from '../audio/analysis.js';

const RES = 200; // fatias por segundo no resumo

export class Waveform {
  constructor({ height = 120 } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'waveform';
    this.canvas.height = height;
    this.height = height;
    this.summary = null;
    this.duration = 0;
  }

  setBuffer(buffer) {
    const d = buffer.getChannelData(0);
    this.duration = buffer.duration;
    this.summary = peaks(d, 0, d.length, Math.max(1, Math.round(buffer.duration * RES)));
  }

  /**
   * @param {object} o
   * @param {number} o.center posição (s) no meio da tela
   * @param {number} [o.windowSec] largura da janela em segundos
   * @param {{bpm:number, downbeatSec:number, color?:string}[]} [o.grids] grades a desenhar
   * @param {{sec:number, color:string, label?:string}[]} [o.markers]
   */
  draw({ center, windowSec = 6, grids = [], markers = [] }) {
    const c = this.canvas;
    const w = c.clientWidth || 600;
    if (c.width !== w) c.width = w;
    const h = this.height;
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0b0d10';
    g.fillRect(0, 0, w, h);
    const t0 = center - windowSec / 2;
    const pxPerSec = w / windowSec;
    const x = (sec) => (sec - t0) * pxPerSec;
    // onda
    if (this.summary) {
      g.fillStyle = '#2fd3c6';
      const mid = h / 2;
      for (let px = 0; px < w; px++) {
        const sec = t0 + px / pxPerSec;
        const i = Math.floor(sec * RES);
        if (i < 0 || i >= this.summary.length) continue;
        const a = this.summary[i] * (h / 2 - 4);
        g.fillRect(px, mid - a, 1, a * 2);
      }
    }
    // grades
    for (const gr of grids) {
      if (!gr || !(gr.bpm > 0)) continue;
      const beat = 60 / gr.bpm;
      const first = Math.ceil((t0 - gr.downbeatSec) / beat);
      const last = Math.floor((t0 + windowSec - gr.downbeatSec) / beat);
      for (let n = first; n <= last; n++) {
        const sec = gr.downbeatSec + n * beat;
        const bar = ((n % 4) + 4) % 4 === 0;
        g.strokeStyle = gr.color || (bar ? '#ff8a1f' : 'rgba(255,255,255,0.55)');
        g.lineWidth = bar ? 2 : 1;
        g.globalAlpha = gr.color ? 0.9 : 1;
        g.beginPath();
        g.moveTo(Math.round(x(sec)) + 0.5, bar ? 0 : h * 0.12);
        g.lineTo(Math.round(x(sec)) + 0.5, bar ? h : h * 0.88);
        g.stroke();
        g.globalAlpha = 1;
      }
    }
    for (const m of markers) {
      g.fillStyle = m.color;
      g.fillRect(Math.round(x(m.sec)) - 1, 0, 3, h);
      if (m.label) {
        g.font = '12px system-ui, sans-serif';
        g.fillText(m.label, Math.round(x(m.sec)) + 4, 14);
      }
    }
    // agulha
    g.fillStyle = '#ffffff';
    g.fillRect(Math.round(w / 2), 0, 2, h);
  }
}
