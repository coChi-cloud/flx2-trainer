// Progresso: histórico por treino (separado por modo), aulas concluídas e backup.
import { h, clear, downloadText, toast, scoreClass } from '../ui/dom.js';
import { getHistory, exportBackup, importBackup, resetAll } from '../storage.js';
import { lessonStatus } from '../lessons/status.js';
import { db } from '../library/db.js';
import { DRILLS } from '../drills/registry.js';
import { CURRICULUM } from '../lessons/index.js';

const SVGNS = 'http://www.w3.org/2000/svg';

function chart(results) {
  const W = 600;
  const H = 160;
  const pad = 26;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart');
  const grid = document.createElementNS(SVGNS, 'g');
  grid.setAttribute('class', 'grid');
  for (const v of [0, 50, 100]) {
    const y = H - pad - (v / 100) * (H - 2 * pad);
    const l = document.createElementNS(SVGNS, 'line');
    l.setAttribute('x1', pad);
    l.setAttribute('x2', W - 8);
    l.setAttribute('y1', y);
    l.setAttribute('y2', y);
    grid.append(l);
    const t = document.createElementNS(SVGNS, 'text');
    t.setAttribute('x', 2);
    t.setAttribute('y', y + 4);
    t.textContent = v;
    svg.append(t);
  }
  svg.append(grid);
  const n = results.length;
  const x = (i) => pad + (n <= 1 ? (W - pad - 8) / 2 : (i / (n - 1)) * (W - pad - 8 - 6));
  const y = (s) => H - pad - (s / 100) * (H - 2 * pad);
  for (const mode of ['controladora', 'simulado']) {
    const pts = results.map((r, i) => ({ r, i })).filter((p) => p.r.mode === mode);
    if (pts.length > 1) {
      const path = document.createElementNS(SVGNS, 'polyline');
      path.setAttribute('points', pts.map((p) => `${x(p.i)},${y(p.r.score)}`).join(' '));
      path.setAttribute('class', `s-${mode}`);
      svg.append(path);
    }
    for (const p of pts) {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', x(p.i));
      c.setAttribute('cy', y(p.r.score));
      c.setAttribute('r', 4);
      c.setAttribute('class', `p-${mode}`);
      const title = document.createElementNS(SVGNS, 'title');
      title.textContent = `${new Date(p.r.date).toLocaleString('pt-BR')} · nota ${p.r.score}${p.r.level ? ` · nível ${p.r.level}` : ''}`;
      c.append(title);
      svg.append(c);
    }
  }
  return svg;
}

export function render(root, _p, app) {
  app.hideVirtual();
  root.append(h('h1', {}, 'Progresso'));
  const all = [...DRILLS.map((d) => ({ id: d.id, nome: d.nome })), { id: 'livre', nome: 'Modo livre' }];
  root.append(
    h('p', { class: 'muted' }, 'Linha cheia verde = com controladora · linha tracejada roxa = simulado. Passe o mouse nos pontos para ver a data.'),
  );
  const grid = h('div', { class: 'grid' });
  for (const d of all) {
    const hs = getHistory(d.id);
    const last = hs.slice(-1)[0];
    grid.append(
      h(
        'div',
        { class: 'card' },
        h('h3', {}, d.nome),
        hs.length ? chart(hs.slice(-40)) : h('p', { class: 'muted' }, 'Ainda sem resultados.'),
        last ? h('p', { class: 'small' }, 'Última: ', h('span', { class: scoreClass(last.score) }, String(last.score)), ` · ${hs.length} tentativas`) : null,
      ),
    );
  }
  root.append(grid);

  root.append(
    h('h2', {}, 'Aulas'),
    h(
      'table',
      { class: 'simple' },
      h('tr', {}, h('th', {}, 'Aula'), h('th', {}, 'Situação')),
      CURRICULUM.map((l) => {
        const st = l.file ? lessonStatus(l) : null;
        return h('tr', {}, h('td', {}, `${l.n}. ${l.titulo}`), h('td', {}, !st ? 'em breve' : st.done ? '✓ concluída' : st.started ? 'em andamento' : 'não começou', st?.quizBest !== null && st?.quizBest !== undefined ? ` · quiz ${st.quizBest}%` : ''));
      }),
    ),
  );

  const fileInput = h('input', { type: 'file', accept: 'application/json', style: { display: 'none' } });
  const withLib = h('input', { type: 'checkbox', checked: true });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files[0];
    if (!f) return;
    try {
      const text = await f.text();
      importBackup(text);
      // análise das faixas (sem os arquivos de áudio)
      const lib = JSON.parse(text).biblioteca || [];
      for (const t of lib) {
        const had = await db.getFile(t.id).catch(() => null);
        await db.putTrack({ ...t, hasFile: !!had?.blob });
      }
      toast(`Backup importado${lib.length ? ` (com ${lib.length} faixa(s) da Biblioteca, sem o áudio)` : ''}.`);
      location.reload();
    } catch (err) {
      toast(err.message || 'Não foi possível importar.', 'err');
    }
  });
  root.append(
    h('h2', {}, 'Backup'),
    h('p', { class: 'muted' }, 'Seu progresso, os ajustes, o mapa da FLX2, o planejador de set e (se você quiser) a análise das suas faixas ficam só neste navegador. Exporte de vez em quando para não perder: limpar os dados do navegador apaga tudo. Os arquivos de áudio não entram no backup.'),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          onclick: async () => {
            const data = JSON.parse(exportBackup());
            if (withLib.checked) data.biblioteca = (await db.listTracks().catch(() => [])).map((t) => ({ ...t, hasFile: false }));
            downloadText(`flx2-trainer-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
          },
        },
        'Exportar backup',
      ),
      h('label', { class: 'small' }, withLib, ' incluir a análise das faixas da Biblioteca (sem o áudio)'),
      h('button', { onclick: () => fileInput.click() }, 'Importar backup'),
      h(
        'button',
        {
          class: 'ghost',
          onclick: () => {
            if (confirm('Apagar todo o progresso, configurações e mapeamentos deste navegador?')) {
              resetAll();
              location.reload();
            }
          },
        },
        'Apagar tudo',
      ),
      fileInput,
    ),
  );
  return () => clear(root);
}
