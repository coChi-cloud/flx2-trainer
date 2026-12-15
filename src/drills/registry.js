// Registro dos treinos. Para adicionar um treino: crie o arquivo em src/drills/ (exportando
// `mount(container, ctx)` que devolve uma função de limpeza) e acrescente uma linha aqui.

export const DRILLS = [
  {
    id: 'onde-fica',
    nome: 'Onde fica?',
    modulo: 1,
    fase: 1,
    descricao: 'O app pede um comando por vez e você executa na FLX2 (real ou virtual). Mede acertos e tempo de reação.',
    controles: 'todos',
    load: () => import('./onde-fica.js'),
  },
  {
    id: 'grade-certa',
    nome: 'Grade certa',
    modulo: 2,
    fase: 2,
    descricao: 'Uma faixa com BPM e começo escondidos: ache o BPM no tap tempo, marque o "1" e acerte a grade em cima da forma de onda.',
    controles: 'pads 1 e 2 (ou espaço) e a tela',
    load: () => import('./grade-certa.js'),
  },
  {
    id: 'conte-a-frase',
    nome: 'Conte a frase',
    modulo: 3,
    fase: 1,
    descricao: 'Toca uma faixa com frases de 8, 16 ou 32 tempos. Aperte um pad no primeiro tempo de cada frase.',
    controles: 'pads (ou barra de espaço)',
    load: () => import('./conte-a-frase.js'),
  },
  {
    id: 'ache-a-secao',
    nome: 'Ache a seção',
    modulo: 3,
    fase: 2,
    descricao: 'Numa faixa com intro, groove, breakdown, build-up, drop e outro, aperte um pad no começo de cada parte.',
    controles: 'pads (ou espaço)',
    load: () => import('./ache-a-secao.js'),
  },
  {
    id: 'beatmatch',
    nome: 'Beatmatch de ouvido',
    modulo: 4,
    fase: 1,
    descricao: 'O deck 2 começa com outro BPM e fora de fase. Iguale ao deck 1 usando só o tempo slider e o jog, de ouvido.',
    controles: 'tempo slider e jog do deck 2',
    load: () => import('./beatmatch.js'),
  },
  {
    id: 'segura-a-deriva',
    nome: 'Segura a deriva',
    modulo: 4,
    fase: 2,
    descricao: 'As faixas começam juntas e o deck 2 vai escorregando. Mantenha o encaixe com o JOG e o TEMPO do deck 2.',
    controles: 'tempo slider e jog do deck 2',
    load: () => import('./segura-a-deriva.js'),
  },
  {
    id: 'troca-de-graves',
    nome: 'Troca de graves',
    modulo: 5,
    fase: 2,
    descricao: 'No começo da frase, abra o LOW de uma faixa e corte o da outra ao mesmo tempo. Três rodadas.',
    controles: 'EQ LOW dos canais 1 e 2',
    load: () => import('./troca-de-graves.js'),
  },
  {
    id: 'volume-igual',
    nome: 'Volume igual',
    modulo: 5,
    fase: 2,
    descricao: 'O deck 2 vem mais alto ou mais baixo. Compare com o crossfader e iguale com o fader do canal 2.',
    controles: 'fader do canal 2 e crossfader',
    load: () => import('./volume-igual.js'),
  },
  {
    id: 'transicao-guiada',
    nome: 'Transição guiada',
    modulo: 6,
    fase: 2,
    descricao: 'Uma mixagem completa com troca de graves, seguindo um roteiro com o que mexer e quando.',
    controles: 'faders e EQ LOW dos canais 1 e 2',
    load: () => import('./transicao-guiada.js'),
  },
  {
    id: 'transicao-tecnica',
    nome: 'Transição por técnica',
    modulo: 6,
    fase: 2,
    descricao: 'Blend longo, filtro, echo out e loop e corte: cada técnica com os seus critérios, no tempo certo.',
    controles: 'faders, EQ LOW, CFX e pads do deck 1 (Pad FX e Beat Loop)',
    load: () => import('./transicao-tecnica.js'),
  },
];

export function getDrill(id) {
  return DRILLS.find((d) => d.id === id);
}
