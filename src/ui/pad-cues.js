// Nomes dos hot cues nos pads da FLX2 virtual (ENTRADA, CHEIA...) quando o deck está no modo Hot Cue.
// Na FLX2 real os pads só acendem (o nome aparece na tela do rekordbox).
import { engine } from '../audio/engine.js';
import { bus } from '../events.js';
import { padModeByDeck } from '../input.js';
import { virtual } from './flx2-virtual.js';
import { cueColor, cueLabel } from './track-art.js';

const SHORT = { ENTRADA: 'ENTRA', SAIDA: 'SAÍDA', 'SAÍDA': 'SAÍDA', PAUSA: 'PAUSA', VOLTA: 'VOLTA', CHEIA: 'CHEIA' };

function update(d) {
  if (!d) return;
  const hot = padModeByDeck[d.n] === 'hotcue';
  for (let i = 0; i < 8; i++) {
    const id = `deck${d.n}.pad${i + 1}`;
    const pos = d.hotcues?.[i];
    if (!hot || pos === null || pos === undefined) {
      virtual.setPadText(id, '');
      continue;
    }
    const named = d.meta?.cues?.find((c) => c.num === i && Math.abs(c.t - pos) < 0.01);
    const label = named ? cueLabel(named) : '';
    virtual.setPadText(id, named ? SHORT[label] || label.slice(0, 6) : `${i + 1}`, named ? cueColor(named) : '#3ddc84');
  }
}

export function initPadCues() {
  engine.subscribe?.((d) => update(d));
  bus.on('padmode', () => {
    if (!engine.ready) return;
    update(engine.deck(1));
    update(engine.deck(2));
  });
}
