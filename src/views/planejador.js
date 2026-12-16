// Planejador de set: faixas à mão, por CSV, pelo XML do rekordbox ou da Biblioteca; nota de cada
// passagem (BPM, tom e energia), curva de energia, sugestão de ordem e exportação.
import { h, clear, toast, downloadText, scoreClass } from '../ui/dom.js';
import { load, save } from '../storage.js';
import { parseCsv, toCsv, parseRekordboxXml, buildRekordboxXml, toCamelot } from '../library/import.js';
import { passScore, setScore, suggestOrder } from '../scoring/set.js';
import { CAMELOT_CODES, keyLabel } from '../scoring/camelot.js';
import { listTracks } from '../library/tracks.js';
import { openTrackPicker } from '../ui/track-picker.js';
import { buildProgram } from '../library/pasta.js';

let uid = 0;
const newId = () => `t${Date.now().toString(36)}${(uid++).toString(36)}`;

export function render(root, _p, app) {
  app.placeVirtual(null, { collapsed: true });
  const P = load().planner || (load().planner = { nome: 'Meu set', tracks: [] });
  let xmlCache = null;
  let fixFirst = true;
  const persist = () => {
    save();
    draw();
  };

  const tools = h('div', { class: 'card' });
  const table = h('div');
  const chart = h('div', { class: 'card' });
  const summary = h('div');

  root.append(
    h('h1', {}, 'Planejador de set'),
    h(
      'p',
      { class: 'muted' },
      'Monte a ordem das músicas antes de tocar. Cada passagem ganha uma nota pelo que dá para medir: BPM perto (até ~4%), tons que combinam na roda Camelot e energia subindo aos poucos. O gosto e a leitura da pista continuam sendo seus.',
    ),
    tools,
    summary,
    table,
    chart,
  );

  // ---------- importar ----------
  const csvIn = h('input', { type: 'file', accept: '.csv,.txt,.tsv,text/csv', hidden: true });
  const xmlIn = h('input', { type: 'file', accept: '.xml,text/xml,application/xml', hidden: true });
  const plSelect = h('select', { hidden: true, 'aria-label': 'Playlist do XML' });
  const form = {
    titulo: h('input', { placeholder: 'Título', 'aria-label': 'Título' }),
    bpm: h('input', { type: 'number', step: '0.1', placeholder: 'BPM', 'aria-label': 'BPM', style: { width: '90px' } }),
    tom: h('select', { 'aria-label': 'Tom' }, h('option', { value: '' }, 'tom?'), CAMELOT_CODES.map((c) => h('option', { value: c }, keyLabel(c)))),
    energia: h('select', { 'aria-label': 'Energia' }, h('option', { value: '' }, 'energia?'), [1, 2, 3, 4, 5].map((n) => h('option', { value: n }, String(n)))),
  };

  csvIn.addEventListener('change', async () => {
    const f = csvIn.files[0];
    if (!f) return;
    const r = parseCsv(await f.text());
    add(r.tracks.map((t) => ({ ...t, origem: 'csv' })));
    toast(`${r.tracks.length} faixa(s) do CSV.${r.avisos.length ? ` Atenção: ${r.avisos.join('; ')}.` : ''}`, r.avisos.length ? 'warn' : 'info', 6000);
    csvIn.value = '';
  });
  xmlIn.addEventListener('change', async () => {
    const f = xmlIn.files[0];
    if (!f) return;
    xmlCache = parseRekordboxXml(await f.text());
    xmlIn.value = '';
    if (!xmlCache.tracks.length) {
      toast(`Nenhuma faixa no XML. ${xmlCache.avisos.join('; ')}`, 'warn', 6000);
      return;
    }
    clear(plSelect).append(
      h('option', { value: '' }, `Escolha a playlist (${xmlCache.playlists.length})…`),
      xmlCache.playlists.map((p, i) => h('option', { value: String(i) }, `${p.nome} (${p.ids.length})`)),
      h('option', { value: 'all' }, `Coleção inteira (${xmlCache.tracks.length})`),
    );
    plSelect.hidden = false;
    toast(`XML lido: ${xmlCache.tracks.length} faixas e ${xmlCache.playlists.length} playlists. Escolha uma playlist.${xmlCache.avisos.length ? ` ${xmlCache.avisos.join('; ')}.` : ''}`, 'info', 6000);
  });
  plSelect.addEventListener('change', () => {
    if (!xmlCache || plSelect.value === '') return;
    const byId = new Map(xmlCache.tracks.map((t) => [t.id, t]));
    const list = plSelect.value === 'all' ? xmlCache.tracks : xmlCache.playlists[Number(plSelect.value)].ids.map((id) => byId.get(id)).filter(Boolean);
    if (list.length > 60) toast('Mais de 60 faixas: a sugestão de ordem fica lenta. Use uma playlist menor.', 'warn', 6000);
    add(list.map((t) => ({ titulo: t.titulo, artista: t.artista, bpm: t.bpm, tom: t.tom, energia: null, duracao: t.duracao, origem: 'xml', rbId: t.id, raw: t.raw })));
    plSelect.value = '';
  });

  const fromTrack = (t) => ({ titulo: t.source === 'pasta' ? t.titulo || t.name : t.name.replace(/\.[^.]+$/, ''), artista: t.source === 'pasta' ? t.artista : '', bpm: t.bpm, tom: t.camelot || '', energia: t.energia || null, duracao: t.duration || null, origem: 'biblioteca' });

  async function fromLibrary() {
    const all = await listTracks().catch(() => []);
    if (!all.length) return toast('A Biblioteca está vazia.', 'info');
    // poucas músicas: traz todas; muitas (a pasta): escolher uma a uma
    if (all.length <= 30) return add(all.map(fromTrack));
    openTrackPicker({ title: 'Trazer músicas para o set', tracks: all, multi: true, onPick: (t) => add([fromTrack(t)]) });
  }

  async function fromLevel() {
    const all = await listTracks().catch(() => []);
    const lv = buildProgram(all.filter((t) => t.source === 'pasta')).get(5);
    if (!lv?.ordem.length) return toast('Não achei o "Nivel 5 - Set completo" na pasta. Conecte a pasta na Biblioteca.', 'info', 5000);
    add(lv.ordem.map(fromTrack));
    toast(`${lv.ordem.length} músicas do Nível 5 no set.`, 'info');
  }

  function add(list) {
    for (const t of list) P.tracks.push({ id: newId(), titulo: t.titulo, artista: t.artista || '', bpm: t.bpm ?? null, tom: t.tom || '', energia: t.energia ?? null, duracao: t.duracao ?? null, origem: t.origem, rbId: t.rbId, raw: t.raw });
    persist();
  }

  function addManual() {
    if (!form.titulo.value.trim()) return toast('Dê um título para a faixa.', 'warn');
    add([{ titulo: form.titulo.value.trim(), bpm: Number(form.bpm.value) || null, tom: form.tom.value, energia: Number(form.energia.value) || null, origem: 'manual' }]);
    form.titulo.value = '';
    form.bpm.value = '';
  }

  clear(tools).append(
    h('div', { class: 'row', style: { alignItems: 'center' } }, h('strong', {}, 'Nome do set'), h('input', { value: P.nome, 'aria-label': 'Nome do set', onchange: (e) => ((P.nome = e.target.value), save()) })),
    h(
      'div',
      { class: 'row' },
      h('button', { onclick: () => csvIn.click() }, 'Importar CSV'),
      h('button', { onclick: () => xmlIn.click() }, 'Importar XML do rekordbox'),
      plSelect,
      h('button', { onclick: fromLibrary }, 'Trazer da Biblioteca'),
      h('button', { onclick: fromLevel }, 'Trazer o set do Nível 5'),
      csvIn,
      xmlIn,
    ),
    h('div', { class: 'row', style: { alignItems: 'center' } }, form.titulo, form.bpm, form.tom, form.energia, h('button', { class: 'primary', onclick: addManual }, 'Adicionar')),
    h(
      'details',
      { class: 'small' },
      h('summary', {}, 'Formatos aceitos'),
      h('p', {}, 'CSV: primeira linha com os nomes das colunas. Reconhece Título/Title, Artista/Artist, BPM, Tom/Key (Am, F#m, 8A…) e Energia (1 a 5), separados por vírgula, ponto e vírgula ou tab.'),
      h('p', {}, 'XML: no rekordbox, exporte a coleção em formato xml (procure a opção de exportar a coleção em xml no menu Arquivo). ⚠ O formato foi implementado pelo padrão conhecido do "rekordbox xml" e ainda precisa ser conferido com um export da sua versão.'),
      h('p', {}, 'A energia não vem do rekordbox: preencha de 1 (calma) a 5 (pico).'),
    ),
  );

  // ---------- tabela ----------
  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= P.tracks.length) return;
    [P.tracks[i], P.tracks[j]] = [P.tracks[j], P.tracks[i]];
    persist();
  }

  function draw() {
    const T = P.tracks;
    const sc = setScore(T);
    clear(summary).append(
      T.length >= 2
        ? h(
            'div',
            { class: 'card row', style: { alignItems: 'center' } },
            h('div', { class: `bigstat ${scoreClass(sc.score)}` }, String(sc.score)),
            h('div', {}, h('strong', {}, `${T.length} faixas`), sc.motivos.map((m) => h('p', { class: 'small' }, m))),
            h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: fixFirst, onchange: (e) => (fixFirst = e.target.checked) }), ' manter a primeira faixa'),
            h(
              'button',
              {
                class: 'primary',
                onclick: () => {
                  const n = T.length;
                  if (n > 60) return toast('Lista grande demais para sugerir (máximo 60).', 'warn');
                  P.tracks = suggestOrder(T, { first: fixFirst ? 0 : null, width: n > 30 ? 30 : 120 });
                  persist();
                  toast(`Nova ordem: nota ${setScore(P.tracks).score}.`, 'info');
                },
              },
              'Sugerir ordem',
            ),
            h('button', { onclick: () => downloadText(`${P.nome || 'set'}.csv`, toCsv(T), 'text/csv') }, 'Exportar CSV'),
            h(
              'button',
              {
                disabled: !T.length || T.some((t) => !t.raw),
                title: T.some((t) => !t.raw) ? 'Só funciona com faixas importadas do XML do rekordbox' : '',
                onclick: () => downloadText(`${P.nome || 'set'}.xml`, buildRekordboxXml(P.nome || 'Set do FLX2 Trainer', T.map((t) => ({ id: t.rbId, raw: t.raw }))), 'application/xml'),
              },
              'Exportar XML para o rekordbox ⚠',
            ),
            h(
              'button',
              {
                class: 'ghost',
                onclick: () => {
                  if (!confirm('Apagar a lista do planejador?')) return;
                  P.tracks = [];
                  persist();
                },
              },
              'Limpar',
            ),
          )
        : h('p', { class: 'muted' }, 'Adicione pelo menos duas faixas.'),
    );
    clear(table).append(
      T.length
        ? h(
            'table',
            { class: 'settable' },
            h('thead', {}, h('tr', {}, ['#', 'Faixa', 'BPM', 'Tom', 'Energia', 'Passagem para a próxima', ''].map((x) => h('th', {}, x)))),
            h(
              'tbody',
              {},
              T.map((t, i) => {
                const pass = i < T.length - 1 ? passScore(t, T[i + 1]) : null;
                return h(
                  'tr',
                  {},
                  h('td', {}, String(i + 1)),
                  h('td', {}, h('strong', {}, t.titulo), t.artista ? h('div', { class: 'muted small' }, t.artista) : null),
                  h('td', {}, h('input', { type: 'number', step: '0.1', value: t.bpm ?? '', style: { width: '80px' }, 'aria-label': `BPM de ${t.titulo}`, onchange: (e) => ((t.bpm = Number(e.target.value) || null), persist()) })),
                  h(
                    'td',
                    {},
                    h(
                      'select',
                      { 'aria-label': `Tom de ${t.titulo}`, onchange: (e) => ((t.tom = e.target.value), persist()) },
                      h('option', { value: '' }, '?'),
                      CAMELOT_CODES.map((c) => h('option', { value: c, selected: t.tom === c }, c)),
                    ),
                  ),
                  h(
                    'td',
                    {},
                    h(
                      'select',
                      { 'aria-label': `Energia de ${t.titulo}`, onchange: (e) => ((t.energia = Number(e.target.value) || null), persist()) },
                      h('option', { value: '' }, '?'),
                      [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: t.energia === n }, String(n))),
                    ),
                  ),
                  h('td', {}, pass ? [h('span', { class: `score-badge ${scoreClass(pass.score)}` }, String(pass.score)), h('span', { class: 'small' }, ` ${pass.motivos.join('; ') || 'ok'}`)] : ''),
                  h(
                    'td',
                    { class: 'nowrap' },
                    h('button', { class: 'small', 'aria-label': 'Subir', onclick: () => move(i, -1) }, '↑'),
                    h('button', { class: 'small', 'aria-label': 'Descer', onclick: () => move(i, 1) }, '↓'),
                    h(
                      'button',
                      {
                        class: 'small ghost',
                        'aria-label': 'Tirar',
                        onclick: () => {
                          T.splice(i, 1);
                          persist();
                        },
                      },
                      '✕',
                    ),
                  ),
                );
              }),
            ),
          )
        : null,
    );
    clear(chart).append(h('h3', {}, 'Curva do set'), energyChart(T));
  }

  draw();
}

/** Gráfico simples: energia (barras) e BPM (linha) ao longo do set. */
export function energyChart(T) {
  if (T.length < 2) return h('p', { class: 'muted small' }, 'A curva aparece com duas faixas ou mais.');
  const W = 600;
  const H = 160;
  const pad = 24;
  const xs = (i) => pad + (i * (W - 2 * pad)) / Math.max(1, T.length - 1);
  const bpms = T.map((t) => t.bpm).filter(Boolean);
  const lo = Math.min(...bpms, 999);
  const hi = Math.max(...bpms, 0);
  const yb = (b) => H - pad - ((b - lo) / Math.max(1, hi - lo)) * (H - 2 * pad);
  const ye = (e) => H - pad - ((e - 1) / 4) * (H - 2 * pad);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'setchart');
  const add = (tag, a) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
    svg.append(e);
    return e;
  };
  T.forEach((t, i) => {
    if (t.energia) add('rect', { x: xs(i) - 9, y: ye(t.energia), width: 18, height: H - pad - ye(t.energia), class: 'bar' });
  });
  const pts = T.map((t, i) => (t.bpm ? `${xs(i)},${yb(t.bpm)}` : null)).filter(Boolean);
  if (pts.length > 1) add('polyline', { points: pts.join(' '), class: 'bpmline' });
  T.forEach((t, i) => {
    if (t.bpm) add('circle', { cx: xs(i), cy: yb(t.bpm), r: 3, class: 'bpmdot' });
  });
  const legend = h('p', { class: 'muted small' }, `Barras = energia (1 a 5). Linha = BPM (de ${bpms.length ? lo.toFixed(0) : '?'} a ${bpms.length ? hi.toFixed(0) : '?'}).`);
  return h('div', {}, svg, legend);
}

export { toCamelot };
