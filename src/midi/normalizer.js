// Converte bytes MIDI da FLX2 em eventos internos com nome semântico.
// Módulo puro (sem DOM): testado em tests/normalizer.test.js.

const NOTE = 'note';
const CC = 'cc';

function keyOf(kind, ch, d1) {
  return `${kind}:${ch}:${d1}`;
}

/**
 * Expande o mapa JSON (formato compacto) em uma lista de entradas resolvidas.
 * @param {object} map conteúdo de flx2-map.json
 * @param {object} overrides entradas aprendidas pelo MIDI Learn: { [chave]: entrada }
 */
export function resolveEntries(map, overrides = {}) {
  const out = [];
  for (const [n, deck] of Object.entries(map.decks)) {
    for (const e of map.deckEntries) {
      out.push({ ...e, control: `deck${n}.${e.control}`, ch: deck.channel });
    }
    for (const e of map.channelEntries) {
      out.push({ ...e, control: `ch${n}.${e.control}`, ch: deck.channel });
    }
    for (const mode of map.padModes) {
      for (let i = 1; i <= 8; i++) {
        const base = { control: `deck${n}.pad${i}`, msg: NOTE, d1: mode.base + i - 1, padMode: mode.id, conf: mode.conf };
        out.push({ ...base, ch: deck.padChannel });
        out.push({ ...base, ch: deck.padShiftChannel, shift: true });
      }
    }
  }
  for (const e of map.globalEntries) out.push({ ...e });

  // Aprendidos substituem as entradas do mesmo controle (mesmo estado de SHIFT), exceto pads.
  const learned = Object.values(overrides || {});
  const replaced = new Set(learned.map((e) => `${e.control}|${!!e.shift}`));
  const kept = out.filter((e) => e.padMode || !replaced.has(`${e.control}|${!!e.shift}`));
  return [...kept, ...learned.map((e) => ({ ...e, conf: 'aprendido' }))];
}

export function createNormalizer(map, overrides = {}) {
  const entries = resolveEntries(map, overrides);
  const index = new Map();
  for (const e of entries) {
    if (e.msg === NOTE) index.set(keyOf(NOTE, e.ch, e.d1), { e, part: 'note' });
    else if (e.msg === 'cc14') {
      index.set(keyOf(CC, e.ch, e.d1), { e, part: 'msb' });
      index.set(keyOf(CC, e.ch, e.lsb), { e, part: 'lsb' });
    } else if (e.msg === 'cc' || e.msg === 'rel') index.set(keyOf(CC, e.ch, e.d1), { e, part: e.msg });
  }
  const ignore = new Set();
  for (const ig of map.ignore || []) {
    for (const ch of ig.channels || [1, 2]) ignore.add(keyOf(ig.msg === NOTE ? NOTE : CC, ch, ig.d1));
  }
  const pairs = new Map(); // estado MSB/LSB por controle

  /**
   * @param {ArrayLike<number>} data bytes MIDI
   * @returns {{events: object[], decoded: object}}
   */
  function handle(data) {
    const b0 = data[0];
    const status = b0 & 0xf0;
    const ch = (b0 & 0x0f) + 1;
    const d1 = data[1];
    const d2 = data[2] ?? 0;
    let kind;
    let velocity = 0;
    if (status === 0x90) {
      kind = NOTE;
      velocity = d2;
    } else if (status === 0x80) {
      kind = NOTE;
      velocity = 0;
    } else if (status === 0xb0) kind = CC;
    else return { events: [], decoded: { kind: 'outro', ch, d1, d2 } };

    const key = keyOf(kind, ch, d1);
    const decoded = { kind, ch, d1, d2 };
    if (ignore.has(key)) return { events: [], decoded: { ...decoded, ignored: true } };
    const hit = index.get(key);
    if (!hit) return { events: [], decoded: { ...decoded, unmapped: true } };

    const { e, part } = hit;
    decoded.control = e.control;
    const common = { control: e.control, shift: !!e.shift };
    if (e.padMode) common.padMode = e.padMode;
    if (e.mode) common.selectMode = e.mode;
    if (e.variant) common.variant = e.variant;
    if (e.vinyl !== undefined) common.vinyl = e.vinyl;

    if (part === 'note') {
      return { events: [{ ...common, action: velocity > 0 ? 'press' : 'release' }], decoded };
    }
    if (part === 'rel') {
      const delta = d2 - 64;
      if (delta === 0) return { events: [], decoded };
      return { events: [{ ...common, action: 'delta', delta }], decoded };
    }
    let value;
    if (part === 'cc') value = d2 / 127;
    else {
      const st = pairs.get(e.control) || { msb: 0, lsb: 0 };
      if (part === 'msb') {
        st.msb = d2;
        value = d2 / 127;
      } else {
        st.lsb = d2;
        value = (st.msb * 128 + st.lsb) / 16383;
      }
      pairs.set(e.control, st);
    }
    value = Math.min(1, Math.max(0, value));
    if (e.invert) value = 1 - value;
    return { events: [{ ...common, action: 'change', value }], decoded };
  }

  return { handle, entries };
}

export function toHex(data) {
  return Array.from(data, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}
