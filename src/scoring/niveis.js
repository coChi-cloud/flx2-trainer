// Programa de níveis da pasta "Treino FLX2" (o roteiro do COMECE AQUI.txt): o que cada nível treina,
// a nota de cada tentativa e quando o nível está "passado". Sem DOM; testado em tests/niveis.test.js.
//
// Uma tentativa = uma transição da música A (deck 1) para a B (deck 2), medida pela tela do nível.
// Campos medidos (todos opcionais, null = não deu para medir):
//   samples          amostras com as duas na pista (mesmo formato do modo livre)
//   sync             usou o SYNC em algum momento
//   entradaFrase     onde a B entrou, em tempos, contado do começo da frase da A (0 = no "1" da frase)
//   entradaSaida     onde a B entrou, em tempos, contado do hot cue SAÍDA da A (0 = bem na SAÍDA)
//   bpmDifEntrada    BPM da B − BPM da A quando a B entrou na pista
//   igualarSeg       segundos entre mexer no TEMPO da B e o BPM ficar igual (até 0,1 BPM)
//   lowBEntrada      posição do LOW da B quando ela entrou (0 a 1; 0,5 = meio)
//   gravesJuntos     tempos com os dois LOW abertos (as duas na pista)
//   semGrave         tempos com os dois LOW fechados (as duas na pista, depois da troca começar)
//   trocaFrase       onde foi a troca de grave, em tempos, contado do começo da frase da A
//   subidaTempos     tempos que a B levou para ir de "entrou" até o volume cheio
//   jeito            nível 4: 1 = soltou no PAD 1 (bumbo); 2 = soltou do começo (sem batida)
//   bumboBFrase      nível 4: onde caiu o 1º bumbo da B, em tempos, contado do começo da frase da A

export const NIVEIS = {
  1: {
    titulo: 'Mesmo BPM',
    treina: 'começar a música B na hora certa',
    passos: [
      'A no deck 1, B no deck 2. Fader do canal 2 fechado.',
      'Toque a A e acompanhe a forma de onda até o hot cue SAÍDA.',
      'Exatamente na SAÍDA da A, aperte o PAD 1 (ENTRADA) da B.',
      'Confira no fone se os bumbos batem juntos; se não, corrija pela borda do jog.',
      'Suba o fader da B em 32 batidas (uma frase) e depois baixe o da A.',
    ],
    dica: 'Para repetir sem esperar a música toda: aperte o PAD 5 (SAÍDA) da A, conte 32 batidas e solte a B com o PAD 1. Faça primeiro com SYNC; quando sair fácil, desligue.',
    passa: 'fazer 5 duplas seguidas, sem SYNC, com nota 70 ou mais e os bumbos juntos',
  },
  2: {
    titulo: 'Acertar o BPM',
    treina: 'igualar a velocidade com o TEMPO',
    passos: [
      'SYNC desligado. A B é de 2 a 4 BPM mais rápida que a A.',
      'Antes de soltar a B, mexa no TEMPO do deck 2 até o BPM ficar igual ao da A.',
      'Faça a virada como no Nível 1 (PAD 1 da B na SAÍDA da A, fader em 32 batidas).',
      'Com a A já fora, volte o TEMPO da B bem devagar até o BPM original.',
    ],
    dica: 'Desafio: esconda o número do BPM (opção na tela) e acerte só de ouvido.',
    passa: 'igualar o BPM em menos de 30 segundos em 3 duplas, com nota 70 ou mais',
  },
  3: {
    titulo: 'Trocar o grave',
    treina: 'usar o LOW para a virada não embolar',
    passos: [
      'Se o BPM for diferente, iguale antes (Nível 2).',
      'Antes de soltar a B, feche o LOW dela todo.',
      'Faça a B entrar e suba o volume: você ouve a B sem grave.',
      'Na virada de uma frase, troque de uma vez: feche o LOW da A e abra o da B.',
      'Espere mais uma frase e tire a A.',
    ],
    dica: 'Regra: só um grave aberto por vez. Dois graves juntos viram lama.',
    passa: 'em 3 duplas, trocar o grave de uma vez no "1" da frase, com nota 70 ou mais',
  },
  4: {
    titulo: 'Entrada sem batida',
    treina: 'contar frases e usar os hot cues',
    passos: [
      'A música B começa sem bumbo.',
      'Jeito 1 (mais fácil): aperte o PAD 1 da B, que já está no primeiro bumbo, no começo de uma frase da A.',
      'Jeito 2 (mais bonito): solte a B do começo por cima do final da A, calculando para o bumbo da B entrar quando o da A estiver saindo (no começo de uma frase da A).',
    ],
    dica: 'No jeito 2, conte quantos tempos a B leva até o bumbo (a tela mostra) e solte essa quantidade de tempos antes do começo da frase da A.',
    passa: 'conseguir os dois jeitos na mesma dupla, com nota 70 ou mais em cada um',
  },
  5: {
    titulo: 'Set completo',
    treina: 'juntar tudo sem parar',
    passos: [
      'Toque as músicas na ordem, sem parar, mesmo se errar.',
      'A cada virada, carregue a próxima do set no deck que ficou livre (botão na tela).',
      'Grave (opção na tela) e escute no dia seguinte.',
      'No fim, a tela mostra as 3 piores viradas: treine só elas.',
    ],
    dica: 'Use tudo dos níveis anteriores: BPM igual antes de soltar, entrada na frase, um grave por vez.',
    passa: 'tocar o set inteiro sem silêncio na pista',
  },
};

/** Distância (em tempos) até o começo de frase mais próximo, com sinal: + = depois. */
export function wrapTo(beats, P = 32) {
  if (beats === null || beats === undefined || !Number.isFinite(beats)) return null;
  return ((((beats + P / 2) % P) + P) % P) - P / 2;
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const r = (v) => Math.round(v);

/** Sincronia das amostras: fração dos tempos (juntas) com bumbos encaixados. */
export function phaseStats(samples = [], { faseMs = 30, bpmDif = 0.15 } = {}) {
  let together = 0;
  let ok = 0;
  let lim = 0;
  const abs = [];
  for (const s of samples) {
    if (!s.bothAudible) continue;
    const b = s.dt / s.beatSec;
    together += b;
    if (Math.abs(s.phaseMs) <= faseMs && Math.abs(s.bpmDiff) <= bpmDif) ok += b;
    if (s.limiterDb < -3) lim += b;
    if (Math.abs(s.phaseMs) < 500) abs.push(Math.abs(s.phaseMs));
  }
  abs.sort((a, b) => a - b);
  return { together, inSync: together ? ok / together : 0, limiterBeats: lim, medianMs: abs.length ? abs[Math.floor(abs.length / 2)] : null };
}

function part(nome, max, frac, obs) {
  return { nome, max, pontos: r(max * clamp(frac)), obs };
}

// pontuação de "entrar no começo da frase": 100% até 1/4 de tempo, 70% até 1 tempo, 30% até 4
function entryFrac(dist) {
  if (dist === null || dist === undefined) return 0.5;
  const d = Math.abs(dist);
  return d <= 0.25 ? 1 : d <= 1 ? 0.7 : d <= 4 ? 0.3 : 0;
}

function entryObs(dist, ref) {
  if (dist === null || dist === undefined) return `não deu para medir onde a B entrou em relação ${ref}`;
  const d = Math.abs(dist);
  if (d <= 0.25) return `a B entrou bem ${ref}`;
  return `a B entrou ${d < 1 ? `${r(d * 4)}/4 de tempo` : `${Math.round(d * 10) / 10} tempos`} ${dist > 0 ? 'depois' : 'antes'} ${ref.replace(/^no /, 'do ').replace(/^na /, 'da ')}`;
}

function syncPart(st, max) {
  if (st.together < 2) return part('Bumbos juntos', max, 0, 'as duas quase não tocaram juntas');
  const frac = clamp((st.inSync - 0.4) / 0.55);
  return part('Bumbos juntos', max, frac, `juntos em ${r(st.inSync * 100)}% do tempo${st.medianMs !== null ? ` (erro típico ${r(st.medianMs)} ms)` : ''}`);
}

function volumePart(t, st, max, { graves = true } = {}) {
  let frac = 1;
  const obs = [];
  if (st.limiterBeats > 2) {
    frac -= Math.min(0.6, st.limiterBeats / 16);
    obs.push(`volume estourando por ${r(st.limiterBeats)} tempos`);
  }
  if (graves && (t.gravesJuntos ?? 0) > 8) {
    frac -= Math.min(0.6, (t.gravesJuntos - 8) / 24);
    obs.push(`graves somados por ${r(t.gravesJuntos)} tempos`);
  }
  return part(graves ? 'Volume e graves' : 'Volume', max, frac, obs.join('; ') || 'sem estouro');
}

function rampPart(t, max) {
  const b = t.subidaTempos;
  if (b === null || b === undefined) return part('Subida do volume', max, 0.5, 'não deu para medir a subida do fader');
  const frac = b >= 16 && b <= 48 ? 1 : b >= 8 && b <= 64 ? 0.6 : 0.25;
  return part('Subida do volume', max, frac, `a B foi do "entrou" ao volume cheio em ${r(b)} tempos (o ideal é uma frase, 32)`);
}

/**
 * Nota de uma tentativa num nível.
 * @returns {{score:number, partes:{nome:string,max:number,pontos:number,obs:string}[], dicas:string[], ok:object}}
 */
export function scoreNivel(nivel, t) {
  const st = phaseStats(t.samples || []);
  const partes = [];
  const dicas = [];
  const ok = {};
  if (nivel === 1 || nivel === 2) {
    // entrada: na SAÍDA (ou em qualquer começo de frase, como no truque do PAD 5 + 32 batidas)
    const dSaida = t.entradaSaida !== null && t.entradaSaida !== undefined ? wrapTo(t.entradaSaida, 32) : null;
    const dFrase = wrapTo(t.entradaFrase, 32);
    const dist = dSaida !== null && Math.abs(dSaida) <= Math.max(Math.abs(dFrase ?? 99), 0.5) ? dSaida : dFrase;
    const ref = dSaida !== null && dist === dSaida ? 'na SAÍDA da A' : 'no começo de uma frase da A';
    if (nivel === 2) {
      const dif = Math.abs(t.bpmDifEntrada ?? 9);
      partes.push(part('BPM igual antes de soltar', 25, dif <= 0.1 ? 1 : dif <= 0.3 ? 0.7 : dif <= 1 ? 0.3 : 0, t.bpmDifEntrada === null || t.bpmDifEntrada === undefined ? 'não deu para medir' : `diferença de ${Math.round(dif * 100) / 100} BPM quando a B entrou`));
      const s = t.igualarSeg;
      partes.push(part('Tempo para igualar', 15, s === null || s === undefined ? 0.5 : s < 30 ? 1 : s < 60 ? 0.6 : 0.3, s === null || s === undefined ? 'você não precisou mexer no TEMPO (ou não deu para medir)' : `igualou em ${r(s)} s`));
      ok.igualou30 = s !== null && s !== undefined && s < 30 && dif <= 0.15;
      if (dif > 0.3) dicas.push('Iguale o BPM antes de soltar a B: olhe o BPM do deck 2 e mexa no TEMPO aos poucos.');
    }
    partes.push(part('Entrada na hora certa', nivel === 1 ? 30 : 15, entryFrac(dist), entryObs(dist, ref)));
    partes.push(syncPart(st, 30));
    if (nivel === 1) partes.push(rampPart(t, 15));
    // nos níveis 1 e 2 o roteiro sobe a B com o grave aberto: só o estouro de volume conta
    partes.push(volumePart(t, st, nivel === 1 ? 10 : 15, { graves: false }));
    ok.entrada = Math.abs(dist ?? 99) <= 1;
    if (!ok.entrada) dicas.push('Solte a B com o PAD 1 exatamente quando a A passar pelo hot cue SAÍDA (ou no "1" de uma frase).');
  } else if (nivel === 3) {
    const low = t.lowBEntrada;
    partes.push(part('LOW da B fechado ao entrar', 15, low === null || low === undefined ? 0.5 : low <= 0.15 ? 1 : low <= 0.3 ? 0.5 : 0, low === null || low === undefined ? 'não deu para medir' : low <= 0.15 ? 'a B entrou sem grave' : 'a B entrou com grave aberto'));
    const juntos = t.gravesJuntos ?? 0;
    const sem = t.semGrave ?? 0;
    const umaVez = Math.max(juntos, sem);
    partes.push(part('Troca de uma vez', 25, umaVez <= 1 ? 1 : umaVez <= 4 ? 0.5 : 0.1, `${r(juntos)} tempos com os dois graves abertos e ${r(sem)} sem nenhum (o ideal é zero: troca seca)`));
    const dTroca = wrapTo(t.trocaFrase, 32);
    const d16 = wrapTo(t.trocaFrase, 16);
    const trocaFrac = dTroca === null ? 0 : Math.abs(dTroca) <= 1 ? 1 : Math.abs(d16) <= 1 ? 0.7 : Math.abs(wrapTo(t.trocaFrase, 8)) <= 1 ? 0.4 : 0.1;
    partes.push(part('Troca no "1" da frase', 20, trocaFrac, dTroca === null ? 'não houve troca de grave' : Math.abs(dTroca) <= 1 ? 'troca no começo da frase' : `troca ${Math.round(Math.abs(dTroca) * 10) / 10} tempos ${dTroca > 0 ? 'depois' : 'antes'} do começo da frase`));
    partes.push(syncPart(st, 25));
    partes.push(volumePart(t, st, 15, { graves: false }));
    ok.trocaNaFrase = dTroca !== null && Math.abs(dTroca) <= 1 && umaVez <= 2;
    if (juntos > 2) dicas.push('Feche o LOW da A e abra o da B no mesmo instante (uma mão em cada knob).');
    if (dTroca !== null && Math.abs(dTroca) > 1) dicas.push('Conte as frases da A (32 tempos) e troque no "1" da próxima.');
  } else if (nivel === 4) {
    const jeito = t.jeito || 1;
    const d = jeito === 2 ? wrapTo(t.bumboBFrase, 32) : wrapTo(t.entradaFrase, 32);
    partes.push(part(jeito === 2 ? 'Bumbo da B no começo da frase (jeito 2)' : 'Entrada no PAD 1 na frase (jeito 1)', 35, d === null ? 0 : Math.abs(d) <= 0.5 ? 1 : Math.abs(d) <= 2 ? 0.6 : Math.abs(wrapTo(d, 16)) <= 1 ? 0.4 : 0.1, d === null ? 'não deu para medir' : Math.abs(d) <= 0.5 ? 'caiu no começo da frase da A' : `${Math.round(Math.abs(d) * 10) / 10} tempos ${d > 0 ? 'depois' : 'antes'} do começo da frase da A`));
    partes.push(syncPart(st, 35));
    partes.push(volumePart(t, st, 30, { graves: false }));
    ok.jeito = jeito;
    ok.frase = d !== null && Math.abs(d) <= 1;
    if (jeito === 2 && !ok.frase) dicas.push('Veja na tela em quantos tempos o bumbo da B entra e solte a B essa quantidade de tempos antes do "1" da frase da A.');
  } else {
    partes.push(syncPart(st, 40));
    const dF = wrapTo(t.entradaFrase, 32);
    partes.push(part('Entrada na frase', 20, entryFrac(dF), entryObs(dF, 'no começo de uma frase da A')));
    partes.push(volumePart(t, st, 25));
    const dif = Math.abs(t.bpmDifEntrada ?? 0);
    partes.push(part('BPM igual', 15, dif <= 0.15 ? 1 : dif <= 0.5 ? 0.5 : 0, `diferença de ${Math.round(dif * 100) / 100} BPM na entrada`));
  }
  if (st.inSync < 0.7 && st.together >= 2) dicas.push(t.sync ? 'Mesmo com SYNC, confira se a grade das duas está certa (Biblioteca → Conferir a grade).' : 'Bumbos se atropelando: corrija pela borda do jog e acerte o TEMPO.');
  const score = r(partes.reduce((s, p) => s + p.pontos, 0) / partes.reduce((s, p) => s + p.max, 0) * 100);
  ok.semSync = !t.sync;
  ok.bumbos = st.inSync >= 0.7;
  return { score, partes, dicas, ok, inSync: st.inSync, juntos: st.together };
}

/**
 * O nível está passado? Usa o histórico de tentativas daquele nível (mais antigas primeiro).
 * @param {number} nivel
 * @param {{score:number, dupla?:string, details?:{ok?:object, sync?:boolean, jeito?:number, completo?:boolean, silencioSeg?:number}}[]} attempts
 * @returns {{passou:boolean, progresso:string}}
 */
export function levelPassed(nivel, attempts) {
  const okd = (a) => a.details?.ok || {};
  if (nivel === 1) {
    let run = 0;
    let best = 0;
    for (const a of attempts) {
      if (a.score >= 70 && okd(a).semSync && okd(a).bumbos) run++;
      else run = 0;
      best = Math.max(best, run);
    }
    return { passou: best >= 5, progresso: `${Math.min(5, best)} de 5 duplas seguidas sem SYNC` };
  }
  if (nivel === 2) {
    const duplas = new Set(attempts.filter((a) => a.score >= 70 && okd(a).igualou30).map((a) => a.dupla));
    return { passou: duplas.size >= 3, progresso: `${Math.min(3, duplas.size)} de 3 duplas com o BPM igual em menos de 30 s` };
  }
  if (nivel === 3) {
    const duplas = new Set(attempts.filter((a) => a.score >= 70 && okd(a).trocaNaFrase).map((a) => a.dupla));
    return { passou: duplas.size >= 3, progresso: `${Math.min(3, duplas.size)} de 3 duplas com a troca no "1" da frase` };
  }
  if (nivel === 4) {
    const by = new Map();
    for (const a of attempts) {
      if (a.score < 70) continue;
      const s = by.get(a.dupla) || new Set();
      s.add(okd(a).jeito || 1);
      by.set(a.dupla, s);
    }
    const both = [...by.values()].some((s) => s.has(1) && s.has(2));
    const one = [...by.values()].some((s) => s.size === 1);
    return { passou: both, progresso: both ? 'os dois jeitos na mesma dupla' : one ? '1 de 2 jeitos numa dupla' : '0 de 2 jeitos' };
  }
  const done = attempts.some((a) => a.details?.completo && (a.details?.silencioSeg ?? 0) < 1);
  return { passou: done, progresso: done ? 'set completo sem silêncio' : 'set ainda não completo' };
}

/**
 * Sugestão do dia (o COMECE AQUI pede 3 duplas por treino, cada uma 3 vezes): o primeiro nível ainda
 * não passado e as duplas menos treinadas (ou com a pior nota) dele.
 * @param {number[]} niveis níveis que existem na pasta (com duplas ou set)
 * @param {Map<number, string[]>} duplasPorNivel
 * @param {(n:number) => object[]} historyOf tentativas de um nível
 */
export function suggestToday(niveis, duplasPorNivel, historyOf, { count = 3 } = {}) {
  for (const n of [...niveis].sort((a, b) => a - b)) {
    const hist = historyOf(n);
    if (levelPassed(n, hist).passou) continue;
    if (n === 5) return { nivel: 5, duplas: [] };
    const duplas = (duplasPorNivel.get(n) || []).map((d) => {
      const hd = hist.filter((a) => a.dupla === d);
      return { dupla: d, vezes: hd.length, melhor: hd.reduce((m, a) => Math.max(m, a.score), 0) };
    });
    duplas.sort((a, b) => Math.min(a.vezes, 3) - Math.min(b.vezes, 3) || a.melhor - b.melhor || a.dupla.localeCompare(b.dupla));
    return { nivel: n, duplas: duplas.slice(0, count) };
  }
  return null;
}
