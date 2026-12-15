// Montagem de set: nota de cada passagem (BPM, tom e energia), nota da ordem inteira,
// sugestão de ordem e o gerador do treino "Monte a ordem". Sem DOM (testado em tests/set.test.js).
import { isCompatible, CAMELOT_CODES, neighbors } from './camelot.js';

/**
 * Nota de uma passagem de a para b (0 a 100): BPM até 40, tom até 35, energia até 25.
 * @param {{bpm:number|null, tom:string, energia:number|null}} a
 */
export function passScore(a, b) {
  const motivos = [];
  let bpmPts = 20;
  if (a.bpm && b.bpm) {
    const d = Math.abs(b.bpm / a.bpm - 1) * 100;
    bpmPts = d <= 2 ? 40 : d <= 4 ? 30 : d <= 6 ? 15 : 0;
    if (d > 4) motivos.push(`salto de BPM de ${d.toFixed(1)}%`);
  }
  let tomPts = 20;
  if (a.tom && b.tom) {
    tomPts = isCompatible(a.tom, b.tom) ? 35 : 0;
    if (!tomPts) motivos.push(`tons que brigam (${a.tom} → ${b.tom})`);
  }
  let enPts = 15;
  if (a.energia && b.energia) {
    const d = b.energia - a.energia;
    enPts = d === 0 || d === 1 ? 25 : d === -1 ? 15 : d === 2 ? 10 : 0;
    if (d <= -2) motivos.push(`a energia cai de ${a.energia} para ${b.energia}`);
    if (d >= 3) motivos.push(`a energia pula de ${a.energia} para ${b.energia}`);
  }
  return { score: bpmPts + tomPts + enPts, motivos, partes: { bpm: bpmPts, tom: tomPts, energia: enPts } };
}

/** Nota da ordem inteira: média das passagens, menos 10 se o pico de energia vier no primeiro terço. */
export function setScore(order) {
  if (order.length < 2) return { score: 0, passagens: [], motivos: [] };
  const passagens = [];
  for (let i = 1; i < order.length; i++) passagens.push(passScore(order[i - 1], order[i]));
  let score = passagens.reduce((a, p) => a + p.score, 0) / passagens.length;
  const motivos = [];
  const en = order.map((t) => t.energia || 0);
  const peak = en.indexOf(Math.max(...en));
  if (Math.max(...en) > 0 && peak < Math.floor(order.length / 3)) {
    score -= 10;
    motivos.push('o pico de energia vem cedo demais: o set começa no topo e não tem para onde subir');
  }
  return { score: Math.max(0, Math.round(score)), passagens, motivos };
}

/**
 * Sugere uma ordem (busca em feixe). Para listas grandes, fica com a melhor que achar.
 * @param {object[]} tracks
 * @param {{first?: number, width?: number}} [o] índice da primeira faixa (opcional)
 */
export function suggestOrder(tracks, { first = null, width = 120 } = {}) {
  const n = tracks.length;
  if (n < 3) return tracks.slice();
  const starts = first !== null ? [first] : [...tracks.keys()];
  let beam = starts.map((i) => ({ seq: [i], used: new Set([i]), sum: 0 }));
  for (let step = 1; step < n; step++) {
    const next = [];
    for (const b of beam) {
      const last = tracks[b.seq[b.seq.length - 1]];
      for (let j = 0; j < n; j++) {
        if (b.used.has(j)) continue;
        const s = passScore(last, tracks[j]).score;
        // empurra a energia a crescer no começo do set
        const shape = step < n / 2 && tracks[j].energia && last.energia && tracks[j].energia < last.energia ? -5 : 0;
        next.push({ seq: [...b.seq, j], used: new Set([...b.used, j]), sum: b.sum + s + shape });
      }
    }
    next.sort((a, b) => b.sum - a.sum);
    beam = next.slice(0, width);
  }
  let best = null;
  for (const b of beam) {
    const order = b.seq.map((i) => tracks[i]);
    const sc = setScore(order).score;
    if (!best || sc > best.sc) best = { order, sc };
  }
  return best.order;
}

const NOMES = ['Aurora', 'Concreto', 'Maré', 'Neblina', 'Fábrica', 'Vidro', 'Satélite', 'Asfalto', 'Brasa', 'Órbita', 'Prisma', 'Túnel', 'Cobalto', 'Miragem'];

/**
 * Gera as faixas do treino "Monte a ordem": existe uma boa ordem (tons vizinhos, BPM subindo
 * devagar, energia crescendo até perto do fim), e a lista chega embaralhada.
 */
export function makeSetPuzzle(n = 6, rnd = Math.random) {
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  let tom = pick(CAMELOT_CODES.filter((c) => c.endsWith('A')));
  let bpm = 118 + Math.floor(rnd() * 4);
  const peakAt = n - 1 - Math.floor(rnd() * 2);
  const nomes = [...NOMES].sort(() => rnd() - 0.5);
  const good = [];
  for (let i = 0; i < n; i++) {
    const energia = Math.max(1, Math.min(5, i <= peakAt ? 1 + Math.round((4 * i) / Math.max(1, peakAt)) : 4));
    good.push({ id: `p${i}`, titulo: nomes[i % nomes.length], artista: '', bpm: Math.round(bpm * 10) / 10, tom, energia });
    bpm += 0.5 + rnd() * 1.5;
    tom = pick(neighbors(tom).filter((c) => c !== tom));
  }
  const shuffled = good.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return { tracks: shuffled, reference: good };
}
