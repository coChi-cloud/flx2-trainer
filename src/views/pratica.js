// Prática do dia: rotina de 15 a 20 minutos montada pelo seu progresso.
import { h, clear } from '../ui/dom.js';
import { LESSONS } from '../lessons/index.js';
import { lessonStatus } from '../lessons/status.js';
import { getHistory, load, save } from '../storage.js';
import { buildRoutine } from '../lessons/pratica.js';
import { getDrill } from '../drills/registry.js';
import { listTracks } from '../library/tracks.js';
import { buildProgram } from '../library/pasta.js';
import { suggestToday, NIVEIS } from '../scoring/niveis.js';

const hoje = () => new Date().toISOString().slice(0, 10);

export async function render(root, _p, app) {
  app.placeVirtual(null, { collapsed: true });
  const lessons = LESSONS.map((l) => {
    const st = lessonStatus(l);
    return { ...l, done: st.done, quizBest: st.quizBest };
  });
  const history = getHistory();
  const { blocos, minutos } = buildRoutine({ lessons, history });
  const P = load().pratica?.dia === hoje() ? load().pratica : (load().pratica = { dia: hoje(), feitos: {} });
  save();
  const startOfDay = new Date(hoje()).getTime();
  const doneToday = (id) => history.some((r) => (id === 'livre' ? r.drill === 'livre' : r.drill === id) && Date.parse(r.date) >= startOfDay);

  const list = h('ol', { class: 'routine' });
  const prog = h('p', {});
  const draw = () => {
    let feitos = 0;
    clear(list).append(
      blocos.map((b, i) => {
        const auto = b.tipo !== 'quiz' && b.tipo !== 'aula' && doneToday(b.id);
        const done = !!P.feitos[i] || auto;
        if (done) feitos++;
        const nome = b.tipo === 'livre' ? 'Modo livre (sessão curta)' : b.tipo === 'quiz' ? `Quiz da aula ${LESSONS.find((l) => l.id === b.aula)?.n ?? ''}` : b.tipo === 'aula' ? 'Tour guiado da FLX2' : getDrill(b.id)?.nome || b.id;
        const href = b.tipo === 'livre' ? '#/livre' : b.tipo === 'quiz' || b.tipo === 'aula' ? `#/aulas/${b.aula}` : `#/treinos/${b.id}`;
        return h(
          'li',
          { class: done ? 'done' : '' },
          h('label', {}, h('input', { type: 'checkbox', checked: done, disabled: auto, onchange: (e) => ((P.feitos[i] = e.target.checked), save(), draw()) })),
          h('div', { class: 'rb' }, h('strong', {}, nome), h('span', { class: 'muted small' }, ` · ${b.minutos} min${b.nivel ? ` · nível ${b.nivel}` : ''}`), h('div', { class: 'small' }, b.motivo)),
          h('a', { class: 'btn', href }, done ? 'De novo' : 'Começar'),
        );
      }),
    );
    prog.textContent = `${feitos} de ${blocos.length} feitos hoje.${feitos === blocos.length ? ' Rotina completa! 🎉' : ''}`;
  };
  root.append(
    h('h1', {}, 'Prática do dia'),
    h('p', { class: 'muted' }, `Uma rotina de ${minutos} minutos montada pelo seu progresso: aquecimento, o foco da semana (o primeiro módulo que falta concluir), o seu ponto fraco e um fechamento. Os treinos feitos hoje são marcados sozinhos.`),
    prog,
    list,
    h('p', { class: 'muted small' }, 'Dica: faça a rotina com a FLX2 sempre que puder; o modo simulado serve para os dias longe dela.'),
  );
  draw();
  // com a pasta conectada: as duplas do dia (o COMECE AQUI pede 3 duplas, cada uma 3 vezes)
  const pasta = (await listTracks().catch(() => [])).filter((t) => t.source === 'pasta');
  const programa = buildProgram(pasta);
  if (programa.size) {
    const s = suggestToday([...programa.keys()], new Map([...programa].map(([n, lv]) => [n, [...lv.duplas.values()].filter((d) => d.A && d.B).map((d) => d.dupla)])), (n) => getHistory(`nivel-${n}`));
    if (s) {
      const done = (d) => history.filter((r) => r.drill === `nivel-${s.nivel}` && r.dupla === d && Date.parse(r.date) >= startOfDay).length;
      root.append(
        h(
          'div',
          { class: 'card' },
          h('h2', {}, `Com as suas músicas: Nível ${s.nivel} — ${NIVEIS[s.nivel].titulo}`),
          s.nivel === 5
            ? h('p', {}, 'Toque o set completo, sem parar.', ' ', h('a', { class: 'btn', href: '#/niveis/5/set' }, 'Começar o set'))
            : h(
                'ul',
                { class: 'routine' },
                s.duplas.map((d) => h('li', {}, h('div', { class: 'rb' }, h('strong', {}, `Dupla ${d.dupla}`), h('span', { class: 'muted small' }, ` · ${done(d.dupla)} de 3 hoje${d.vezes ? ` · melhor ${d.melhor}` : ''}`)), h('a', { class: 'btn', href: `#/niveis/${s.nivel}/${d.dupla}` }, 'Treinar'))),
              ),
          h('p', { class: 'muted small' }, 'Cada dupla 3 vezes; 30 minutos bastam.'),
        ),
      );
    }
  }
}
