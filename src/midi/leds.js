// LEDs da FLX2 por MIDI-OUT. Mensagens conferidas na lista oficial (coluna MIDI-OUT): o computador
// manda a mesma nota que o botão manda, com velocidade 0x7F (acende) ou 0x00 (apaga).
// - deck (canal 1/2): PLAY 11, CUE 12, BEAT SYNC 88
// - canal do mixer (canal 1/2): CUE de fone 84
// - geral (canal 7): MASTER CUE 99, SMART FADER 1
// - pads: canal 8/10, nota = base do modo + número do pad − 1 (Hot Cue 0, Pad FX 16, Beat Loop 96, Sampler 48)
// - "track load": canal 16, nota 0 (deck 1) ou 1 (deck 2), 0x7F
// ⚠ O jeito de acender (o que fica aceso, quando) é do app, não é cópia do rekordbox.

export const PAD_BASE = { hotcue: 0, padfx: 16, beatloop: 96, sampler: 48 };
const DECK_NOTES = { play: 11, cue: 12, sync: 88 };

/** Bytes MIDI para acender/apagar o LED de um controle (null = controle sem LED conhecido). */
export function ledMessage(controlId, on, { padMode = 'hotcue' } = {}) {
  const v = on ? 0x7f : 0x00;
  let m;
  if ((m = /^deck([12])\.(play|cue|sync)$/.exec(controlId))) return [0x90 | (Number(m[1]) - 1), DECK_NOTES[m[2]], v];
  if ((m = /^ch([12])\.cue$/.exec(controlId))) return [0x90 | (Number(m[1]) - 1), 84, v];
  if (controlId === 'master.cue') return [0x96, 99, v];
  if (controlId === 'smartfader') return [0x96, 1, v];
  if ((m = /^deck([12])\.pad([1-8])$/.exec(controlId))) {
    const ch = m[1] === '1' ? 8 : 10;
    return [0x90 | (ch - 1), (PAD_BASE[padMode] ?? 0) + Number(m[2]) - 1, v];
  }
  return null;
}

/** Modo Vinyl (canal 1/2, nota 23). A FLX2 não troca o modo sozinha: quem manda é o app. */
export function vinylModeMessages(on) {
  const v = on ? 0x7f : 0x00;
  return [
    [0x90, 23, v],
    [0x91, 23, v],
  ];
}

export function trackLoadMessage(deck) {
  return [0x9f, deck - 1, 0x7f];
}

/**
 * Espelho dos LEDs: guarda o último estado enviado e só manda o que mudou.
 * @param {(bytes:number[])=>boolean} send
 */
export function createLedMirror(send) {
  const sent = new Map();
  let enabled = true;
  return {
    set(controlId, on, opts) {
      if (!enabled) return;
      const key = `${controlId}|${opts?.padMode || ''}`;
      if (sent.get(key) === on) return;
      const msg = ledMessage(controlId, on, opts);
      if (msg && send(msg)) sent.set(key, on);
    },
    reset() {
      sent.clear();
    },
    setEnabled(v) {
      enabled = v;
    },
    get enabled() {
      return enabled;
    },
  };
}
