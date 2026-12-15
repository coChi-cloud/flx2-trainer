// Persistência local: progresso, histórico de treinos, configurações e ajustes.
// Tudo fica no navegador. Use exportar/importar para backup.

const KEY = 'flx2-trainer:v1';

const DEFAULTS = {
  settings: {
    tempoRange: 8, // ±% do tempo slider
    tempoDownIsFaster: true, // padrão Pioneer: puxar o slider para baixo acelera
    crossfaderCurve: 'suave', // 'suave' | 'corte'
    calibrationMs: 0, // latência total medida na calibração
    forcedMode: null, // null = automático | 'controladora' | 'simulado'
    showKeyHints: true,
    ledsOn: true, // acender os LEDs da FLX2 real (MIDI-OUT)
    vinylMode: true, // topo do jog faz scratch (como o modo Vinyl do rekordbox)
    scratchSens: 0.012, // segundos de música por "passo" do jog no scratch (⚠ ajustar com a FLX2)
  },
  lessons: {}, // { [lessonId]: { checklist: {idx: true}, done: bool } }
  history: [], // [{ drill, score, mode, date, details }]
  midiMapOverrides: {}, // { [entryKey]: entry } salvos pelo MIDI Learn / assistente
  layoutOverrides: {}, // { [controlId]: {x, y} } ajustes da FLX2 virtual
  planner: { nome: 'Meu set', tracks: [] }, // planejador de set (lista em ordem)
};

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

function safeGet() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return clone(DEFAULTS);
    const data = JSON.parse(raw);
    return {
      ...clone(DEFAULTS),
      ...data,
      settings: { ...DEFAULTS.settings, ...(data.settings || {}) },
    };
  } catch {
    return clone(DEFAULTS);
  }
}

let cache = null;

export function load() {
  if (!cache) cache = safeGet();
  return cache;
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(load()));
  } catch (err) {
    console.warn('[storage] não foi possível salvar', err);
  }
}

export function getSettings() {
  return load().settings;
}

export function setSetting(key, value) {
  load().settings[key] = value;
  save();
}

export function addResult(result) {
  const entry = { date: new Date().toISOString(), ...result };
  load().history.push(entry);
  // mantém o histórico enxuto
  if (load().history.length > 2000) load().history.splice(0, load().history.length - 2000);
  save();
  return entry;
}

export function getHistory(drillId) {
  const h = load().history;
  return drillId ? h.filter((r) => r.drill === drillId) : h;
}

export function getLessonState(id) {
  const l = load().lessons;
  if (!l[id]) l[id] = { checklist: {}, done: false };
  return l[id];
}

export function setLessonCheck(id, idx, checked) {
  getLessonState(id).checklist[idx] = checked;
  save();
}

export function exportBackup() {
  return JSON.stringify({ app: 'flx2-trainer', exportedAt: new Date().toISOString(), data: load() }, null, 2);
}

export function importBackup(json) {
  const parsed = JSON.parse(json);
  if (parsed?.app !== 'flx2-trainer' || !parsed.data) throw new Error('Arquivo de backup inválido.');
  cache = { ...clone(DEFAULTS), ...parsed.data, settings: { ...DEFAULTS.settings, ...(parsed.data.settings || {}) } };
  save();
}

export function resetAll() {
  cache = clone(DEFAULTS);
  save();
}
