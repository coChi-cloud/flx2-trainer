// Desenhos pequenos das faixas: forma de onda resumida (colorida pelo grave), hot cues e pausas.
// Usado na Biblioteca, no seletor de músicas e nos decks.

const lerp = (a, b, t) => Math.round(a + (b - a) * t);

/** Cor da fatia: verde-água no médio/agudo, laranja quando é quase tudo grave. */
export function sliceColor(lowShare) {
  const t = Math.max(0, Math.min(1, (lowShare - 0.25) / 0.6));
  return `rgb(${lerp(47, 255, t)},${lerp(211, 138, t)},${lerp(198, 31, t)})`;
}

/** Cor do hot cue: a do XML (R,G,B) ou uma padrão por número. */
export function cueColor(c) {
  if (Array.isArray(c?.cor) && c.cor.length === 3) return `rgb(${c.cor[0]},${c.cor[1]},${c.cor[2]})`;
  return ['#3ddc84', '#ff8a1f', '#4f7cff', '#ff4d4d', '#ff2d8a', '#ffd23d', '#9b6bff', '#2fd3c6'][((c?.num ?? 0) % 8 + 8) % 8];
}

/** Nome curto do cue para caber no pad ("ENTRADA", "CHEIA"...). */
export function cueLabel(c) {
  if (!c) return '';
  const n = (c.nome || '').trim();
  if (!n) return `HOT ${String.fromCharCode(65 + (c.num ?? 0))}`;
  return n === 'SAIDA' ? 'SAÍDA' : n;
}

/**
 * Desenha a forma de onda resumida de uma faixa num canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {{overview?:number[], overviewLow?:number[], duration?:number, cues?:object[], breaks?:number[][]}} t
 * @param {{cues?:boolean, labels?:boolean, bg?:string}} o
 */
export function drawOverview(canvas, t, { cues = true, labels = false, bg = '#0a0c0f', top: topIn = null } = {}) {
  const g = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const ov = t.overview || [];
  const low = t.overviewLow || [];
  const dur = t.duration || 0;
  // pausas (sem bumbo) ao fundo
  if (dur) {
    g.fillStyle = 'rgba(79,124,255,0.18)';
    for (const [a, b] of t.breaks || []) g.fillRect((a / dur) * W, 0, ((b - a) / dur) * W, H);
  }
  const top = topIn ?? (labels ? 12 : 1);
  const mid = top + (H - top) / 2;
  const half = (H - top) / 2 - 1;
  for (let x = 0; x < W; x++) {
    const i = Math.floor((x / W) * ov.length);
    const v = (ov[i] || 0) / 255;
    g.fillStyle = sliceColor((low[i] || 0) / 255);
    g.fillRect(x, mid - v * half, 1, Math.max(1, v * half * 2));
  }
  if (cues && dur) {
    g.font = '10px system-ui, sans-serif';
    for (const c of t.cues || []) {
      const x = Math.round((c.t / dur) * W);
      g.fillStyle = cueColor(c);
      g.fillRect(x - 1, 0, 2, H);
      if (labels) g.fillText(cueLabel(c), Math.min(x + 3, W - 40), 9);
    }
  }
}
