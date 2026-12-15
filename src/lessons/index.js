// Currículo. Aulas com `file` já existem; as outras chegam nos próximos blocos da Fase 2.
// Para adicionar uma aula: crie o .md em content/lessons/ e preencha `file` aqui.

export const CURRICULUM = [
  { id: '01-setup-e-tour', n: 1, titulo: 'Setup e tour da FLX2', file: 'content/lessons/01-setup-e-tour.md', treino: 'onde-fica', meta: 70 },
  { id: '02-biblioteca', n: 2, titulo: 'Biblioteca e preparação no rekordbox', file: 'content/lessons/02-biblioteca.md', treino: 'grade-certa', meta: 70 },
  { id: '03-ouvido-musical', n: 3, titulo: 'Ouvido musical: tempo, compasso, frases e estrutura', file: 'content/lessons/03-ouvido-musical.md', treino: 'conte-a-frase', meta: 70 },
  { id: '04-beatmatching', n: 4, titulo: 'Beatmatching', file: 'content/lessons/04-beatmatching.md', treino: 'beatmatch', meta: 70 },
  { id: '05-volume-eq', n: 5, titulo: 'Volume e EQ', file: 'content/lessons/05-volume-eq.md', treino: 'troca-de-graves', meta: 70 },
  { id: '06-transicoes', n: 6, titulo: 'Transições essenciais', file: 'content/lessons/06-transicoes.md', treino: 'transicao-guiada', meta: 70 },
  { id: '07-pads', n: 7, titulo: 'Performance pads', file: 'content/lessons/07-pads.md', treino: 'hotcue-no-tempo', meta: 70 },
  { id: '08-harmonica', n: 8, titulo: 'Mixagem harmônica', file: 'content/lessons/08-harmonica.md', treino: 'combina-ou-briga', meta: 70 },
  { id: '09-set', n: 9, titulo: 'Montagem de set', file: 'content/lessons/09-set.md', treino: 'monte-a-ordem', meta: 70 },
  { id: '10-gravar', n: 10, titulo: 'Gravar e avaliar', file: 'content/lessons/10-gravar.md', treino: null, meta: null },
  { id: '11-pista', n: 11, titulo: 'Tocar para pessoas', file: 'content/lessons/11-pista.md', treino: null, meta: null },
];

export const LESSONS = CURRICULUM.filter((l) => l.file);

export function getLesson(id) {
  return CURRICULUM.find((l) => l.id === id);
}
