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
    id: 'conte-a-frase',
    nome: 'Conte a frase',
    modulo: 3,
    fase: 1,
    descricao: 'Toca uma faixa com frases de 8, 16 ou 32 tempos. Aperte um pad no primeiro tempo de cada frase.',
    controles: 'pads (ou barra de espaço)',
    load: () => import('./conte-a-frase.js'),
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
];

export function getDrill(id) {
  return DRILLS.find((d) => d.id === id);
}
