// Biblioteca: suas músicas, arrastadas para o app. Tudo fica neste navegador (IndexedDB);
// nada é enviado para a internet.
import { h, clear, fmt, toast } from '../ui/dom.js';
import { listTracks, importFiles, updateTrack, removeTrack, detectTrackKey, isKeyGuess } from '../library/tracks.js';
import { pastaSection } from './biblioteca-pasta.js';
import { gridEditor } from '../ui/grid-editor.js';
import { CAMELOT_CODES, keyLabel } from '../scoring/camelot.js';

function mmss(s) {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function overviewCanvas(t) {
  const c = h('canvas', { class: 'mini-wave', width: 300, height: 34 });
  const g = c.getContext('2d');
  g.fillStyle = '#0b0d10';
  g.fillRect(0, 0, 300, 34);
  g.fillStyle = '#2fd3c6';
  const ov = t.overview || [];
  for (let x = 0; x < 300; x++) {
    const v = (ov[Math.floor((x / 300) * ov.length)] || 0) / 255;
    g.fillRect(x, 17 - v * 15, 1, v * 30);
  }
  return c;
}

function relativeOf(code) {
  return code.endsWith('A') ? code.replace(/A$/, 'B') : code.replace(/B$/, 'A');
}

function keyTag(t, refresh) {
  if (t.camelotDetected === undefined && t.hasFile && !t.camelot) {
    // faixa importada antes da detecção de tom existir
    return h(
      'button',
      {
        class: 'ghost small',
        onclick: async (e) => {
          e.target.disabled = true;
          e.target.textContent = 'Analisando…';
          try {
            await detectTrackKey(t.id);
          } catch (err) {
            toast(err.message, 'warn');
          }
          refresh();
        },
      },
      'Detectar o tom',
    );
  }
  if (isKeyGuess(t)) {
    const conf = t.keyConfidence > 0.5 ? 'confiança boa' : t.keyConfidence > 0.2 ? 'confiança média' : 'confiança baixa';
    return h(
      'span',
      { class: 'row', style: { gap: '6px', alignItems: 'center' } },
      h('span', { class: `tag ${t.keyConfidence > 0.2 ? '' : 'warn'}` }, `palpite do app (${conf})`),
      h(
        'button',
        {
          class: 'ghost small',
          title: 'Marca o palpite como conferido (por exemplo, bate com o rekordbox)',
          onclick: async () => {
            await updateTrack(t.id, { keyChecked: true });
            refresh();
          },
        },
        'Está certo',
      ),
    );
  }
  if (t.camelot) return h('span', { class: 'tag ok' }, 'tom conferido');
  return null;
}

export async function render(root, _p, app) {
  app.placeVirtual(null, { collapsed: true });
  let keepFile = true;
  let editor = null;
  const status = h('p', { class: 'muted' });
  const pasta = pastaSection({ onEdit: (t) => openEditor(t) });
  const list = h('div', { class: 'tracklist' });
  const editorBox = h('div');
  const usage = h('p', { class: 'muted small' });
  const input = h('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.aif,.aiff,.flac,.m4a,.aac,.ogg', multiple: true, hidden: true });
  const drop = h(
    'div',
    { class: 'dropzone', tabindex: 0, onclick: () => input.click(), onkeydown: (e) => e.key === 'Enter' && input.click() },
    h('strong', {}, 'Arraste suas músicas para cá'),
    h('span', { class: 'muted small' }, 'ou clique para escolher (MP3, WAV, AIFF, FLAC, M4A — o que o seu navegador abrir)'),
  );

  root.append(
    h('h1', {}, 'Biblioteca'),
    h(
      'p',
      { class: 'muted' },
      'Use as suas músicas no modo livre, no programa de níveis e nos treinos. O jeito mais fácil é conectar a pasta onde elas já estão (a mesma do rekordbox). O app sabe o BPM, onde cai o "1", o tom (palpite) e os hot cues de cada uma; confira a grade das que parecerem estranhas.',
    ),
    h('div', { class: 'card privacy' }, h('strong', {}, 'As músicas nunca saem do seu computador. '), 'As da pasta são lidas direto dela; as que você arrasta ficam guardadas só neste navegador (IndexedDB). Este app não tem servidor, login nem estatística de uso. Apagar os dados do site apaga a biblioteca (os arquivos da pasta continuam lá).'),
    pasta.el,
    h('h2', {}, 'Músicas soltas'),
    h('p', { class: 'muted small' }, 'Para uma música que não está na pasta: arraste aqui e o app analisa e guarda no navegador.'),
    drop,
    input,
    h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: keepFile, onchange: (e) => (keepFile = e.target.checked) }), ' Guardar o arquivo no navegador (assim não precisa arrastar de novo depois)'),
    status,
    editorBox,
    list,
    usage,
  );

  async function handle(files) {
    if (!files?.length) return;
    const res = await importFiles([...files], { keepFile, onProgress: (m) => (status.textContent = m) });
    const ok = res.filter((r) => r.ok).length;
    const bad = res.filter((r) => !r.ok);
    status.textContent = `${ok} faixa(s) analisada(s).${bad.length ? ` Não deu certo: ${bad.map((b) => `${b.name} (${b.motivo})`).join('; ')}.` : ''}`;
    refresh();
  }
  input.addEventListener('change', () => handle(input.files));
  const over = (e) => {
    e.preventDefault();
    drop.classList.add('over');
  };
  const leave = () => drop.classList.remove('over');
  const onDrop = (e) => {
    e.preventDefault();
    leave();
    handle(e.dataTransfer?.files);
  };
  root.addEventListener('dragover', over);
  root.addEventListener('dragleave', leave);
  root.addEventListener('drop', onDrop);

  function bulkKeyButton(tracks) {
    const old = tracks.filter((t) => t.camelotDetected === undefined && t.hasFile && !t.camelot);
    if (old.length < 2) return null;
    return h(
      'p',
      {},
      h(
        'button',
        {
          onclick: async (e) => {
            e.target.disabled = true;
            let i = 0;
            for (const t of old) {
              e.target.textContent = `Analisando ${++i} de ${old.length}…`;
              try {
                await detectTrackKey(t.id);
              } catch {
                /* sem o arquivo: pula */
              }
              await new Promise((r) => setTimeout(r, 0));
            }
            refresh();
          },
        },
        `Detectar o tom das ${old.length} faixas importadas antes`,
      ),
    );
  }

  async function refresh() {
    let tracks = [];
    try {
      tracks = (await listTracks()).filter((t) => t.source !== 'pasta');
    } catch (e) {
      clear(list).append(h('p', {}, `A biblioteca não abriu: ${e.message}`));
      return;
    }
    clear(list).append(
      tracks.length ? h('h2', {}, `${tracks.length} faixa(s)`) : h('p', { class: 'muted' }, 'Nenhuma faixa ainda.'),
      bulkKeyButton(tracks),
      tracks.map((t) =>
        h(
          'div',
          { class: 'card track' },
          h('div', { class: 'row', style: { alignItems: 'center' } }, h('strong', {}, t.name), t.gridChecked ? h('span', { class: 'tag ok' }, 'grade conferida') : h('span', { class: 'tag warn' }, 'conferir a grade'), t.hasFile ? null : h('span', { class: 'tag' }, 'só a análise (arquivo não guardado)')),
          overviewCanvas(t),
          h(
            'p',
            { class: 'small' },
            `${mmss(t.duration)} · ${t.bpm ? `${fmt(t.bpm, 2)} BPM` : 'BPM não encontrado'}${!t.gridChecked && t.bpmDetected ? ` (análise ${t.confidence > 0.5 ? 'confiável' : t.confidence > 0.2 ? 'razoável' : 'fraca'})` : ''}`,
          ),
          h(
            'div',
            { class: 'row', style: { alignItems: 'center' } },
            h('label', { class: 'small' }, 'Tom (Camelot) '),
            h(
              'select',
              {
                'aria-label': `Tom de ${t.name}`,
                onchange: async (e) => {
                  await updateTrack(t.id, { camelot: e.target.value, keyChecked: !!e.target.value });
                  toast('Tom salvo.', 'info', 1200);
                  refresh();
                },
              },
              h('option', { value: '' }, 'não sei'),
              CAMELOT_CODES.map((c) => h('option', { value: c, selected: t.camelot === c }, keyLabel(c))),
            ),
            keyTag(t, refresh),
            h('label', { class: 'small' }, 'Energia '),
            h(
              'select',
              { 'aria-label': `Energia de ${t.name}`, onchange: (e) => updateTrack(t.id, { energia: Number(e.target.value) || null }) },
              h('option', { value: '' }, '—'),
              [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: t.energia === n }, String(n))),
            ),
            h('button', { disabled: !t.hasFile, onclick: () => openEditor(t) }, 'Conferir a grade'),
            h(
              'button',
              {
                class: 'ghost',
                onclick: async () => {
                  if (!confirm(`Apagar "${t.name}" da biblioteca do app? (o arquivo no seu computador continua lá)`)) return;
                  await removeTrack(t.id);
                  refresh();
                },
              },
              'Apagar',
            ),
          ),
          isKeyGuess(t)
            ? h(
                'p',
                { class: 'muted small' },
                `O tom é um palpite do app. O erro mais comum é trocar pelo relativo (o mesmo número com a outra letra: ${relativeOf(t.camelot)}); para mixar, dá na mesma. Se o rekordbox mostrar outro tom, escolha o dele aqui: ele analisa melhor.`,
              )
            : null,
        ),
      ),
    );
    try {
      const est = await navigator.storage?.estimate?.();
      if (est) usage.textContent = `Espaço usado por este site no navegador: ${fmt((est.usage || 0) / 1e6, 0)} MB de ${fmt((est.quota || 0) / 1e9, 1)} GB disponíveis.`;
    } catch {
      /* sem estimativa */
    }
  }

  function openEditor(t) {
    editor?.destroy();
    clear(editorBox);
    editor = gridEditor(t, {
      onSave: async (patch) => {
        await updateTrack(t.id, { ...patch, gridUser: true });
        toast('Grade salva.', 'info', 1500);
        refresh();
        if (t.source === 'pasta') pasta.refresh();
      },
      onClose: () => {
        clear(editorBox);
        editor = null;
      },
    });
    editorBox.append(editor.el);
    editorBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  refresh();
  return () => editor?.destroy();
}

