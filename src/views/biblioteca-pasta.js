// Biblioteca: a pasta de músicas do computador (conectar, liberar, ler de novo, analisar o que falta)
// e a lista das músicas dela, agrupada por nível/pasta.
import { h, clear, fmt, toast } from '../ui/dom.js';
import { folderApi, folderStatus, chooseFolder, reopenFolder, useFileList, scanFolder, forgetFolder, analyzePending, folderInfo, cueChecks } from '../library/pasta.js';
import { listTracks, decodeAudio, loadIntoDeck } from '../library/tracks.js';
import { engine } from '../audio/engine.js';
import { drawOverview, cueColor, cueLabel } from '../ui/track-art.js';
import { mmss } from '../ui/session-report.js';
import { keyLabel } from '../scoring/camelot.js';

const ORDER = ['Nível 1', 'Nível 2', 'Nível 3', 'Nível 4', 'Nível 5', 'Pasta principal', 'Acervo'];

export function groupRank(g) {
  const i = ORDER.indexOf(g);
  return i >= 0 ? i : ORDER.length;
}

/** Ordem das músicas da pasta: nível, dupla, A antes de B, ordem do set, nome. */
export function pastaSort(a, b) {
  return (
    groupRank(a.grupo) - groupRank(b.grupo) ||
    String(a.grupo).localeCompare(String(b.grupo)) ||
    (a.dupla || '').localeCompare(b.dupla || '') ||
    (a.papel || '').localeCompare(b.papel || '') ||
    (a.ordem ?? 999) - (b.ordem ?? 999) ||
    (a.bpm || 0) - (b.bpm || 0) ||
    a.name.localeCompare(b.name, 'pt-BR')
  );
}

// ouvir um trecho (8 s) a partir de um ponto, no deck 1, para conferir um hot cue de ouvido
let previewTimer = null;
export async function previewAt(t, sec) {
  await engine.ensure();
  const d = engine.deck(1);
  if (d.meta?.own !== t.id) await loadIntoDeck(d, t);
  clearTimeout(previewTimer);
  d.seek(Math.max(0, sec));
  if (!d.playing) d.play();
  previewTimer = setTimeout(() => d.pause(), 8000);
}

export function stopPreview() {
  clearTimeout(previewTimer);
  if (engine.ready) engine.deck(1).pause();
}

export async function pastaTracks() {
  return (await listTracks()).filter((t) => t.source === 'pasta').sort(pastaSort);
}

/**
 * Cartão da pasta + lista. `onEdit(t)` abre o editor de grade da Biblioteca.
 */
export function pastaSection({ onEdit }) {
  const box = h('div', { class: 'card pasta' });
  const listBox = h('div', { class: 'pasta-list' });
  const msg = h('p', { class: 'muted small' });
  let busy = false;
  let filtro = '';
  const open = new Set(['Nível 1']);
  const dirInput = h('input', { type: 'file', webkitdirectory: true, directory: true, multiple: true, hidden: true });
  dirInput.addEventListener('change', async () => {
    if (!dirInput.files?.length) return;
    useFileList(dirInput.files);
    await doScan();
  });

  async function doScan() {
    busy = true;
    await renderCard();
    try {
      const r = await scanFolder({ onProgress: (m) => (msg.textContent = m) });
      msg.textContent = `${r.nome}: ${r.total} músicas${r.xml ? ` · hot cues de ${r.xml}` : ' · sem XML do rekordbox (sem hot cues)'}${r.pacote ? ' · análise pronta' : ''}${r.semAnalise ? ` · ${r.semAnalise} ainda sem análise` : ''}.`;
    } catch (e) {
      if (e?.name !== 'AbortError') toast(e.message || String(e), 'warn', 6000);
    }
    busy = false;
    await renderCard();
    await renderList();
  }

  async function renderCard() {
    const st = await folderStatus();
    const info = await folderInfo();
    const tracks = st.conectada ? await pastaTracks() : [];
    const pend = tracks.filter((t) => !t.analise).length;
    clear(box).append(
      h('h2', {}, 'Pasta de músicas'),
      h(
        'p',
        { class: 'muted' },
        'O app lê as músicas direto de uma pasta do seu computador, sem copiar nada, e usa os hot cues do XML do rekordbox e a análise que estiverem nela. As músicas não saem do computador.',
      ),
      !st.conectada
        ? h(
            'div',
            { class: 'row' },
            folderApi()
              ? h(
                  'button',
                  {
                    class: 'primary',
                    disabled: busy,
                    onclick: async () => {
                      try {
                        await chooseFolder();
                      } catch (e) {
                        if (e?.name !== 'AbortError') toast(e.message, 'warn');
                        return;
                      }
                      await doScan();
                    },
                  },
                  'Conectar a pasta',
                )
              : h('button', { class: 'primary', onclick: () => dirInput.click() }, 'Escolher a pasta'),
            h('span', { class: 'muted small' }, 'Ex.: Música › rekordbox › Treino FLX2'),
          )
        : !st.ok
          ? h(
              'div',
              { class: 'row' },
              h('span', {}, `Pasta "${st.nome}" conectada. O navegador pede um clique para liberar a leitura a cada visita.`),
              h(
                'button',
                {
                  class: 'primary',
                  onclick: async () => {
                    if (await reopenFolder()) await doScan();
                    else toast('Sem a permissão, o app não consegue ler as músicas.', 'warn');
                  },
                },
                'Liberar a pasta',
              ),
            )
          : h(
              'div',
              {},
              h(
                'p',
                {},
                h('strong', {}, st.nome),
                ` · ${tracks.length} músicas`,
                info?.xml ? ` · hot cues de ${info.xml}` : '',
                info?.pacote ? ' · análise pronta' : '',
                st.modo === 'sessao' ? ' · escolhida só nesta visita' : '',
              ),
              h(
                'div',
                { class: 'row' },
                h('button', { disabled: busy, onclick: doScan }, 'Ler a pasta de novo'),
                pend
                  ? h(
                      'button',
                      {
                        disabled: busy,
                        onclick: async () => {
                          busy = true;
                          await renderCard();
                          await analyzePending({ onProgress: (m) => (msg.textContent = m), decode: decodeAudio });
                          busy = false;
                          msg.textContent = 'Análise pronta.';
                          await renderCard();
                          await renderList();
                        },
                      },
                      `Analisar as ${pend} que faltam`,
                    )
                  : null,
                h(
                  'button',
                  {
                    class: 'ghost',
                    disabled: busy,
                    onclick: async () => {
                      if (!confirmLike()) return;
                      await forgetFolder();
                      msg.textContent = 'Pasta desconectada. As músicas continuam no seu computador.';
                      await renderCard();
                      await renderList();
                    },
                  },
                  'Desconectar',
                ),
              ),
            ),
      msg,
      dirInput,
    );
  }

  // sem diálogo do navegador (que trava o app): segundo clique confirma
  let armed = 0;
  function confirmLike() {
    if (Date.now() - armed < 4000) return true;
    armed = Date.now();
    toast('Clique em "Desconectar" de novo para confirmar.', 'info', 3500);
    return false;
  }

  async function renderList() {
    const tracks = await pastaTracks();
    clear(listBox);
    if (!tracks.length) return;
    const q = filtro.trim().toLowerCase();
    const shown = q ? tracks.filter((t) => `${t.name} ${t.rel} ${t.bpm} ${t.camelot}`.toLowerCase().includes(q)) : tracks;
    const groups = new Map();
    for (const t of shown) {
      if (!groups.has(t.grupo)) groups.set(t.grupo, []);
      groups.get(t.grupo).push(t);
    }
    const search = h('input', {
      type: 'search',
      placeholder: 'Buscar por nome, BPM ou tom…',
      value: filtro,
      'aria-label': 'Buscar nas músicas da pasta',
      oninput: (e) => {
        filtro = e.target.value;
        clearTimeout(search.t);
        search.t = setTimeout(renderList, 200);
      },
    });
    listBox.append(h('div', { class: 'row' }, search, h('span', { class: 'muted small' }, `${shown.length} de ${tracks.length}`)));
    for (const [g, items] of groups) {
      const isOpen = q || open.has(g);
      const head = h(
        'button',
        {
          class: 'group-head',
          'aria-expanded': String(!!isOpen),
          onclick: () => {
            if (open.has(g)) open.delete(g);
            else open.add(g);
            renderList();
          },
        },
        `${isOpen ? '▾' : '▸'} ${g}`,
        h('span', { class: 'muted small' }, ` · ${items.length} músicas`),
      );
      listBox.append(head);
      if (!isOpen) continue;
      listBox.append(h('div', { class: 'pasta-rows' }, items.map((t) => row(t))));
    }
  }

  function row(t) {
    const cv = h('canvas', { width: 220, height: 26, class: 'mini-wave' });
    drawOverview(cv, t);
    const tags = [];
    if (t.dupla) tags.push(h('span', { class: 'tag' }, `dupla ${t.dupla}${t.papel ? ` ${t.papel}` : ''}`));
    if (t.ordem && !t.dupla && t.nivel) tags.push(h('span', { class: 'tag' }, `#${t.ordem}`));
    if (!t.analise) tags.push(h('span', { class: 'tag warn' }, t.analiseErro ? 'análise falhou' : 'sem análise'));
    else if (!t.gridChecked) tags.push(h('span', { class: 'tag warn' }, 'grade duvidosa'));
    const details = h('div', { class: 'pasta-details', hidden: true });
    const el = h(
      'div',
      { class: 'pasta-row' },
      h(
        'button',
        {
          class: 'pasta-main',
          onclick: () => {
            details.hidden = !details.hidden;
            if (!details.hidden && !details.firstChild) details.append(...detailsOf(t));
          },
        },
        h('span', { class: 'pasta-name' }, t.name),
        h('span', { class: 'pasta-meta' }, `${t.bpm ? fmt(t.bpm, t.bpm % 1 ? 2 : 0) : '?'} BPM · ${t.camelot || '?'} · ${t.duration ? mmss(t.duration) : '?'}`),
        cv,
        h(
          'span',
          { class: 'cue-dots', title: t.cues.map((c) => cueLabel(c)).join(', ') },
          t.cues.map((c) => h('i', { style: { background: cueColor(c) } })),
        ),
        ...tags,
      ),
      details,
    );
    return el;
  }

  function detailsOf(t) {
    const checks = new Map(cueChecks(t).map((c) => [c.num, c]));
    const big = h('canvas', { width: 900, height: 70, class: 'wave' });
    drawOverview(big, t, { labels: true });
    const grid = t.gridUser
      ? 'conferida por você'
      : t.analise
        ? `análise do app${t.gridFit !== null && t.gridFit !== undefined ? ` · ${Math.round(t.gridFit * 100)}% dos bumbos na linha${Math.abs(t.gridDrift || 0) > 10 ? ` · escorrega ${Math.abs(t.gridDrift)} ms do começo ao fim` : ''}` : ` (confiança ${Math.round((t.confidence || 0) * 100)}%)`}${t.gridChecked ? '' : ' — confira de ouvido'}`
        : 'sem análise';
    return [
      big,
      h(
        'dl',
        { class: 'kv' },
        h('dt', {}, 'Arquivo'),
        h('dd', {}, t.rel),
        h('dt', {}, 'Grade'),
        h('dd', {}, `${t.bpm ? fmt(t.bpm, 3) : '?'} BPM · primeiro "1" em ${fmt(t.downbeatSec || 0, 3)} s · ${grid}`),
        h('dt', {}, 'Tom'),
        h('dd', {}, t.camelot ? `${keyLabel(t.camelot)}${t.keyChecked ? '' : ' (palpite do app)'}` : 'não sei'),
        h('dt', {}, 'Volume'),
        h('dd', {}, t.lufs !== null && t.lufs !== undefined ? `${fmt(t.lufs, 1)} LUFS` : '?'),
        h('dt', {}, 'Bumbo'),
        h('dd', {}, t.firstKickSec !== null && t.firstKickSec !== undefined ? `primeiro em ${mmss(t.firstKickSec)}${t.breaks?.length ? ` · ${t.breaks.length} pausa(s) sem bumbo` : ''}` : '?'),
        h('dt', {}, 'Hot cues'),
        h(
          'dd',
          {},
          t.cues.length
            ? t.cues.map((c) =>
                h(
                  'button',
                  {
                    class: 'cue-chip',
                    style: { borderColor: cueColor(c) },
                    title: 'Ouvir 8 s a partir daqui',
                    onclick: () => previewAt(t, c.t).catch((e) => toast(e.message, 'warn', 5000)),
                  },
                  `PAD ${c.num + 1} ${cueLabel(c)} ${mmss(c.t)}${c.t !== c.orig ? ` (encaixado, estava ${Math.abs(c.ms)} ms ${c.ms > 0 ? 'depois' : 'antes'} da batida)` : ''}`,
                  checks.get(c.num) ? h('span', { class: checks.get(c.num).ok === false ? 'warn-text' : 'muted' }, ` · ${checks.get(c.num).ok === true ? '✓ ' : checks.get(c.num).ok === false ? '⚠ ' : ''}${checks.get(c.num).texto}`) : null,
                ),
              )
            : 'nenhum',
        ),
        t.comentario ? h('dt', {}, 'Comentário') : null,
        t.comentario ? h('dd', {}, t.comentario) : null,
      ),
      h('p', { class: 'muted small' }, 'Clique num hot cue para ouvir 8 s a partir dele.'),
      h('div', { class: 'row' }, h('button', { onclick: () => previewAt(t, Math.max(0, t.downbeatSec || 0)).catch((e) => toast(e.message, 'warn', 5000)) }, 'Ouvir o começo'), h('button', { class: 'ghost', onclick: stopPreview }, 'Parar'), h('button', { onclick: () => onEdit(t) }, 'Conferir a grade')),
    ];
  }

  const el = h('div', {}, box, listBox);
  renderCard().then(async () => {
    const st = await folderStatus();
    if (st.conectada) renderList();
  });
  return { el, refresh: async () => (await renderCard(), renderList()) };
}
