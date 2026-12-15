// Desafios opcionais do modo livre: metas e restrições. Sem DOM (testado em tests/livre.test.js).
// Cada desafio recebe o resumo da sessão e diz se foi cumprido e o que falta.

export const CHALLENGES = [
  {
    id: 'cinco-em-dez',
    nome: '5 transições em 10 minutos',
    descricao: 'Faça 5 transições com nota antes de 10 minutos de sessão.',
    check: (s) => {
      const inTime = s.transitions.filter((t) => t.endSec <= 600).length;
      return { ok: inTime >= 5, falta: inTime >= 5 ? '' : `${inTime} de 5 dentro de 10 min${s.durationSec > 600 ? ' (o tempo acabou)' : ''}` };
    },
  },
  {
    id: 'so-filtro-e-fader',
    nome: 'Só filtro e fader',
    descricao: 'Mixe sem mexer no EQ (HI, MID, LOW): só o CFX (filtro), os faders e o crossfader. Pelo menos 2 transições.',
    check: (s) => {
      const ok = s.eqMoves === 0 && s.transitions.length >= 2;
      return { ok, falta: s.eqMoves ? `o EQ foi mexido ${s.eqMoves} vez(es)` : ok ? '' : `${s.transitions.length} de 2 transições` };
    },
  },
  {
    id: 'sem-sync',
    nome: 'Sem SYNC',
    descricao: 'Três transições sem apertar o BEAT SYNC nenhuma vez, todas com nota 70 ou mais.',
    check: (s) => {
      const good = s.transitions.filter((t) => t.score >= 70).length;
      const ok = !s.syncUsed && good >= 3;
      return { ok, falta: s.syncUsed ? 'o SYNC foi usado' : ok ? '' : `${good} de 3 transições com 70 ou mais` };
    },
  },
  {
    id: 'subir-120-128',
    nome: 'De 120 para 128 BPM sem salto',
    descricao: 'Comece em 120 BPM e termine em 128 ou mais, sem nenhum salto de velocidade audível (mais de 1,5% em 2 segundos numa faixa que está tocando sozinha).',
    setup: { bpmInicial: 120 },
    check: (s) => {
      const start = s.bpmPath.length ? s.bpmPath[0].bpm : null;
      const end = s.bpmPath.length ? s.bpmPath[s.bpmPath.length - 1].bpm : null;
      const jumps = countJumps(s.bpmPath);
      const ok = start !== null && start <= 121 && end >= 127.9 && jumps === 0;
      const falta = [];
      if (start === null) falta.push('nenhuma música tocou');
      else if (start > 121) falta.push(`começou em ${start.toFixed(1)} BPM`);
      if (end !== null && end < 127.9) falta.push(`terminou em ${end.toFixed(1)} BPM`);
      if (jumps) falta.push(`${jumps} salto(s) de velocidade`);
      return { ok, falta: falta.join(', ') };
    },
  },
];

/**
 * Conta saltos audíveis no caminho de BPM: variação maior que 1,5% em até 2 s
 * enquanto o deck tocava sozinho na pista.
 * @param {{t:number, bpm:number, alone:boolean}[]} path
 */
export function countJumps(path, pct = 1.5, windowSec = 2) {
  let jumps = 0;
  let last = -Infinity;
  for (let i = 0; i < path.length; i++) {
    if (!path[i].alone) continue;
    for (let j = i - 1; j >= 0 && path[i].t - path[j].t <= windowSec; j--) {
      if (!path[j].alone || path[j].deck !== path[i].deck) continue;
      if (Math.abs(path[i].bpm / path[j].bpm - 1) * 100 > pct && path[i].t - last > windowSec) {
        jumps++;
        last = path[i].t;
        break;
      }
    }
  }
  return jumps;
}

export function getChallenge(id) {
  return CHALLENGES.find((c) => c.id === id) || null;
}
