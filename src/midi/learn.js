// MIDI Learn: descobre qual mensagem a FLX2 manda para um controle.
// inferEntry é puro (testado); o resto depende da conexão MIDI.

/**
 * Deduz uma entrada de mapa a partir das mensagens capturadas enquanto o usuário mexia no controle.
 * @param {number[][]} messages bytes MIDI recebidos (na ordem)
 * @param {string} controlId id interno (ex.: 'deck1.play')
 * @param {string} kind tipo do controle no catálogo: button | pad | knob | fader | jog
 * @returns {object|null}
 */
export function inferEntry(messages, controlId, kind) {
  const parsed = messages
    .map((m) => ({ status: m[0] & 0xf0, ch: (m[0] & 0x0f) + 1, d1: m[1], d2: m[2] ?? 0 }))
    .filter((m) => m.status === 0x90 || m.status === 0x80 || m.status === 0xb0);
  if (!parsed.length) return null;

  if (kind === 'button' || kind === 'pad') {
    const press = parsed.find((m) => m.status === 0x90 && m.d2 > 0);
    if (!press) return null;
    return { control: controlId, msg: 'note', ch: press.ch, d1: press.d1 };
  }

  const ccs = parsed.filter((m) => m.status === 0xb0);
  if (!ccs.length) return null;
  // CC mais frequente = controle principal
  const count = new Map();
  for (const m of ccs) {
    const k = `${m.ch}:${m.d1}`;
    count.set(k, (count.get(k) || 0) + 1);
  }
  const [bestKey] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  const [ch, d1] = bestKey.split(':').map(Number);
  const mainValues = ccs.filter((m) => m.ch === ch && m.d1 === d1).map((m) => m.d2);

  if (kind === 'jog') {
    return { control: controlId, msg: 'rel', ch, d1 };
  }
  // 14 bits: MSB em d1 (0..31) e LSB em d1 + 32
  const msb = d1 < 32 ? d1 : d1 - 32;
  const hasPair = ccs.some((m) => m.ch === ch && m.d1 === msb + 32) && ccs.some((m) => m.ch === ch && m.d1 === msb);
  if (hasPair) return { control: controlId, msg: 'cc14', ch, d1: msb, lsb: msb + 32 };
  // valores sempre em torno de 64 = codificação relativa
  if (mainValues.every((v) => v >= 0x38 && v <= 0x48 && v !== 0x40)) return { control: controlId, msg: 'rel', ch, d1 };
  return { control: controlId, msg: 'cc', ch, d1 };
}

export function overrideKey(entry) {
  return `${entry.control}|${entry.shift ? 'shift' : 'normal'}`;
}

/**
 * Captura mensagens até o usuário parar de mexer (silêncio de `quietMs`).
 * @param {(fn: (data:number[]) => void) => () => void} subscribe função que assina as mensagens cruas
 */
export function captureMessages(subscribe, { quietMs = 700, maxMs = 15000 } = {}) {
  return new Promise((resolve) => {
    const msgs = [];
    let quietTimer = null;
    const done = () => {
      unsub();
      clearTimeout(quietTimer);
      clearTimeout(maxTimer);
      resolve(msgs);
    };
    const unsub = subscribe((data) => {
      msgs.push(Array.from(data));
      clearTimeout(quietTimer);
      quietTimer = setTimeout(done, quietMs);
    });
    const maxTimer = setTimeout(done, maxMs);
  });
}
