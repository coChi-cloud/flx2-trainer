// Gerador de faixas de treino: bateria, baixo e acordes sintetizados no próprio app.
// Como o app sabe o BPM, o tom, a grade e onde começa cada seção, as faixas servem de gabarito.
// planTrack() é puro (testado em Node); renderTrack() usa OfflineAudioContext (navegador).

// Tons menores na roda Camelot (coluna A). pc = classe de altura (0 = Dó).
export const MINOR_KEYS = [
  { camelot: '1A', nome: 'Lá♭ menor', curto: 'G♯m', pc: 8 },
  { camelot: '2A', nome: 'Mi♭ menor', curto: 'E♭m', pc: 3 },
  { camelot: '3A', nome: 'Si♭ menor', curto: 'B♭m', pc: 10 },
  { camelot: '4A', nome: 'Fá menor', curto: 'Fm', pc: 5 },
  { camelot: '5A', nome: 'Dó menor', curto: 'Cm', pc: 0 },
  { camelot: '6A', nome: 'Sol menor', curto: 'Gm', pc: 7 },
  { camelot: '7A', nome: 'Ré menor', curto: 'Dm', pc: 2 },
  { camelot: '8A', nome: 'Lá menor', curto: 'Am', pc: 9 },
  { camelot: '9A', nome: 'Mi menor', curto: 'Em', pc: 4 },
  { camelot: '10A', nome: 'Si menor', curto: 'Bm', pc: 11 },
  { camelot: '11A', nome: 'Fá♯ menor', curto: 'F♯m', pc: 6 },
  { camelot: '12A', nome: 'Dó♯ menor', curto: 'C♯m', pc: 1 },
];

// Gerador pseudoaleatório com semente (resultados reprodutíveis nos testes)
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const ELEMENTS = ['kick', 'hat', 'openhat', 'clap', 'bass', 'chord'];

// Estruturas: lista de seções { name, bars, el: {kick, hat, ...} }
function structureFull() {
  return [
    { name: 'intro', label: 'Intro', bars: 8, el: { kick: 1, hat: 1 } },
    { name: 'groove', label: 'Groove', bars: 16, el: { kick: 1, hat: 1, clap: 1, bass: 1 } },
    { name: 'breakdown', label: 'Breakdown', bars: 8, el: { hat: 1, chord: 1 } },
    { name: 'drop', label: 'Drop', bars: 8, el: { kick: 1, hat: 1, openhat: 1, clap: 1, bass: 1, chord: 1 } },
    { name: 'outro', label: 'Outro', bars: 8, el: { kick: 1, hat: 1 } },
  ];
}

// Arranjo com build-up, para o treino "Ache a seção"
function structureArranjo() {
  return [
    { name: 'intro', label: 'Intro', bars: 8, el: { kick: 1, hat: 1 } },
    { name: 'groove', label: 'Groove', bars: 8, el: { kick: 1, hat: 1, clap: 1, bass: 1 } },
    { name: 'breakdown', label: 'Breakdown', bars: 8, el: { hat: 1, chord: 1 } },
    { name: 'build', label: 'Build-up', bars: 8, el: { hat: 1, chord: 1, roll: 1 } },
    { name: 'drop', label: 'Drop', bars: 8, el: { kick: 1, hat: 1, openhat: 1, clap: 1, bass: 1, chord: 1 } },
    { name: 'outro', label: 'Outro', bars: 4, el: { kick: 1, hat: 1 } },
  ];
}

function structureLoop(bars) {
  return [{ name: 'loop', label: 'Loop', bars, el: { kick: 1, hat: 1, clap: 1, bass: 1 } }];
}

// Para o treino de frases: cada frase muda alguma coisa no arranjo.
function structurePhrases(phraseBeats, phrases) {
  const barsPerPhrase = phraseBeats / 4;
  const cycle = [
    { kick: 1, hat: 1 },
    { kick: 1, hat: 1, bass: 1 },
    { kick: 1, hat: 1, clap: 1, bass: 1 },
    { kick: 1, hat: 1, openhat: 1, clap: 1, bass: 1, chord: 1 },
    { hat: 1, chord: 1 },
    { kick: 1, hat: 1, clap: 1, bass: 1, chord: 1 },
  ];
  const out = [];
  for (let i = 0; i < phrases; i++) out.push({ name: `frase${i + 1}`, label: `Frase ${i + 1}`, bars: barsPerPhrase, el: cycle[i % cycle.length] });
  return out;
}

/**
 * Planeja uma faixa (sem gerar áudio).
 * @param {object} o
 * @param {number} o.bpm
 * @param {'full'|'loop'|'phrases'} [o.structure]
 * @param {number} [o.bars] usado no 'loop'
 * @param {number} [o.phraseBeats] usado em 'phrases' (8, 16 ou 32)
 * @param {number} [o.phrases] quantidade de frases em 'phrases'
 * @param {'crash'|'fill'|'none'} [o.phraseCue] marcação audível no início de cada frase
 * @param {string} [o.camelot] ex.: '8A'
 * @param {boolean} [o.sectionCrash] crash no começo de cada seção ('full' e 'arranjo'; padrão: sim)
 * @param {number} [o.leadSec] segundos de silêncio antes do primeiro som
 * @param {number} [o.pickupBeats] 0 a 3: a faixa começa com esses tempos antes do primeiro "1"
 *   (o primeiro bumbo deixa de ser o primeiro tempo do compasso). O compasso cortado vira a seção 'pickup'.
 */
export function planTrack(o) {
  const bpm = o.bpm;
  const structure = o.structure || 'full';
  const phraseBeats = o.phraseBeats || 32;
  let sections;
  if (structure === 'loop') sections = structureLoop(o.bars || 16);
  else if (structure === 'phrases') sections = structurePhrases(phraseBeats, o.phrases || 8);
  else if (structure === 'arranjo') sections = structureArranjo();
  else sections = structureFull();
  // intro sem bumbo (para treinar "entrada sem batida")
  if (o.introSemBumbo && sections[0]) sections[0] = { ...sections[0], label: 'Intro sem bumbo', el: { ...sections[0].el, kick: 0, hat: 1, chord: 1 } };
  const pickup = Math.max(0, Math.min(3, Math.round(o.pickupBeats || 0)));
  if (pickup) sections = [{ name: 'pickup', label: 'Anacruse', bars: 1, el: { kick: 1, hat: 1 } }, ...sections];
  const key = MINOR_KEYS.find((k) => k.camelot === o.camelot) || MINOR_KEYS[7];
  const beatSec = 60 / bpm;
  let bar = 0;
  const secOut = [];
  for (const s of sections) {
    secOut.push({ name: s.name, label: s.label, startBeat: bar * 4, endBeat: (bar + s.bars) * 4, el: s.el });
    bar += s.bars;
  }
  const bars = bar;
  const beats = bars * 4;
  const ev = Object.fromEntries([...ELEMENTS, 'crash', 'fill'].map((k) => [k, []]));
  // progressão i – VI – III – VII (1 compasso cada)
  const prog = [
    { off: 0, triad: [0, 3, 7] },
    { off: 8, triad: [0, 4, 7] },
    { off: 3, triad: [0, 4, 7] },
    { off: 10, triad: [0, 4, 7] },
  ];
  const bassRoot = 36 + key.pc; // oitava 2
  const chordRoot = 48 + key.pc; // oitava 3
  for (const s of secOut) {
    for (let b = s.startBeat; b < s.endBeat; b++) {
      const barIdx = Math.floor(b / 4);
      const beatInBar = b % 4;
      const ch = prog[barIdx % 4];
      if (s.el.kick) ev.kick.push(b);
      if (s.el.hat) ev.hat.push(b + 0.5);
      if (s.el.openhat) ev.openhat.push(b + 0.5);
      if (s.el.clap && (beatInBar === 1 || beatInBar === 3)) ev.clap.push(b);
      if (s.el.bass) {
        const down = ch.off > 6 ? 12 : 0;
        for (const sub of [0.5, 0.75]) ev.bass.push({ beat: b + sub, dur: 0.2, midi: bassRoot + ch.off - down + (sub === 0.75 && beatInBar === 3 ? 7 : 0) });
      }
      if (s.el.roll) {
        // caixa cada vez mais rápida até o drop: semínimas, colcheias e semicolcheias
        const prog = (b - s.startBeat) / (s.endBeat - s.startBeat);
        const subs = prog < 0.5 ? [0] : prog < 0.75 ? [0, 0.5] : [0, 0.25, 0.5, 0.75];
        for (const sub of subs) ev.fill.push(b + sub);
      }
      if (s.el.chord && beatInBar === 0) {
        ev.chord.push({ beat: b, dur: 4, notes: ch.triad.map((t) => chordRoot + ch.off + t - (ch.off > 6 ? 12 : 0)) });
      }
    }
  }
  // frases e marcações
  const phrases = [];
  for (let b = 0; b < beats; b += phraseBeats) phrases.push(b);
  const cue = o.phraseCue ?? (structure === 'phrases' ? 'crash' : 'crash');
  if (cue === 'crash') for (const p of phrases) ev.crash.push(p);
  if (cue === 'fill') for (const p of phrases) if (p > 0) for (const sub of [0, 0.25, 0.5, 0.75]) ev.fill.push(p - 1 + sub);
  // começo de cada seção tem um crash na estrutura completa (a não ser que o treino desligue)
  if ((structure === 'full' || structure === 'arranjo') && o.sectionCrash !== false)
    for (const s of secOut) if (!ev.crash.includes(s.startBeat)) ev.crash.push(s.startBeat);
  ev.crash.sort((a, b) => a - b);
  ev.fill.sort((a, b) => a - b);
  // anacruse: corta o começo do primeiro compasso
  const cut = pickup ? 4 - pickup : 0;
  if (cut) for (const k of Object.keys(ev)) ev[k] = ev[k].filter((e) => (typeof e === 'number' ? e : e.beat) >= cut);
  const leadSec = Math.max(0, o.leadSec || 0);
  const firstBeatSec = leadSec - cut * beatSec;

  return {
    bpm,
    beatSec,
    bars,
    beats,
    durationSec: firstBeatSec + beats * beatSec + 1.5, // cauda para o último som
    // tempo (em s) do tempo 0 da grade; negativo quando há anacruse
    firstBeatSec,
    pickupBeats: pickup,
    // primeiro som da faixa, em tempos da grade
    startBeat: cut,
    key,
    structure,
    phraseBeats,
    phrases,
    sections: secOut,
    events: ev,
  };
}

/**
 * Trecho tonal curto (acordes + baixo, com chimbal leve) num tom Camelot, para ouvir combinações.
 * Menor (A): i – VI – III – VII. Maior (B): I – V – vi – IV. Um acorde por compasso.
 * @param {object} o { pc (0..11), minor (bool), bars, bpm, startBeat, hats }
 */
export function planHarmony({ pc, minor = true, bars = 4, bpm = 120, startBeat = 0, hats = true }) {
  const beatSec = 60 / bpm;
  const prog = minor
    ? [
        { off: 0, triad: [0, 3, 7] },
        { off: 8, triad: [0, 4, 7] },
        { off: 3, triad: [0, 4, 7] },
        { off: 10, triad: [0, 4, 7] },
      ]
    : [
        { off: 0, triad: [0, 4, 7] },
        { off: 7, triad: [0, 4, 7] },
        { off: 9, triad: [0, 3, 7] },
        { off: 5, triad: [0, 4, 7] },
      ];
  const ev = Object.fromEntries([...ELEMENTS, 'crash', 'fill'].map((k) => [k, []]));
  for (let bar = 0; bar < bars; bar++) {
    const ch = prog[bar % 4];
    const b0 = startBeat + bar * 4;
    const down = ch.off > 6 ? 12 : 0;
    ev.chord.push({ beat: b0, dur: 4, notes: ch.triad.map((t) => 48 + pc + ch.off + t - down) });
    for (let k = 0; k < 4; k++) {
      ev.bass.push({ beat: b0 + k + 0.5, dur: 0.35, midi: 36 + pc + ch.off - down });
      if (hats) ev.hat.push(b0 + k + 0.5);
    }
  }
  return { bpm, beatSec, beats: startBeat + bars * 4, durationSec: (startBeat + bars * 4) * beatSec + 1.5, firstBeatSec: 0, events: ev };
}

/** Junta os eventos de vários planos (mesmo BPM) num só, para tocar dois tons juntos. */
export function mergePlans(...plans) {
  const out = { ...plans[0], events: Object.fromEntries(Object.keys(plans[0].events).map((k) => [k, []])) };
  for (const p of plans) {
    for (const [k, list] of Object.entries(p.events)) out.events[k].push(...list);
    out.beats = Math.max(out.beats, p.beats);
    out.durationSec = Math.max(out.durationSec, p.durationSec);
  }
  return out;
}

// ---------------- síntese (navegador) ----------------

function noiseBuffer(ctx, seconds = 1, seed = 7) {
  const r = rng(seed);
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  return buf;
}

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function env(g, t, peak, attack, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

/**
 * Gera o áudio da faixa planejada.
 * @param {ReturnType<typeof planTrack>} plan
 * @param {typeof OfflineAudioContext} [Ctx]
 * @returns {Promise<AudioBuffer>}
 */
export async function renderTrack(plan, Ctx = globalThis.OfflineAudioContext) {
  const sr = 44100;
  const ctx = new Ctx(2, Math.ceil(plan.durationSec * sr), sr);
  const out = ctx.createGain();
  out.gain.value = 0.7;
  out.connect(ctx.destination);
  const noise = noiseBuffer(ctx, 2);
  const T = (beat) => plan.firstBeatSec + beat * plan.beatSec;

  const drumBus = ctx.createGain();
  drumBus.gain.value = 0.9;
  drumBus.connect(out);

  // Kick
  for (const b of plan.events.kick) {
    const t = T(b);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    const g = ctx.createGain();
    env(g, t, 1.0, 0.002, 0.38);
    o.connect(g).connect(drumBus);
    o.start(t);
    o.stop(t + 0.45);
  }
  // Hats
  const hatFilter = ctx.createBiquadFilter();
  hatFilter.type = 'highpass';
  hatFilter.frequency.value = 7500;
  hatFilter.connect(drumBus);
  const playNoise = (t, peak, decay, dest, offset = 0) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const g = ctx.createGain();
    env(g, t, peak, 0.001, decay);
    src.connect(g).connect(dest);
    src.start(t, offset % 1.5, decay + 0.05);
  };
  plan.events.hat.forEach((b, i) => playNoise(T(b), 0.22, 0.045, hatFilter, i * 0.013));
  plan.events.openhat.forEach((b, i) => playNoise(T(b), 0.12, 0.22, hatFilter, i * 0.017));
  // Clap
  const clapFilter = ctx.createBiquadFilter();
  clapFilter.type = 'bandpass';
  clapFilter.frequency.value = 1400;
  clapFilter.Q.value = 0.9;
  clapFilter.connect(drumBus);
  plan.events.clap.forEach((b, i) => {
    const t = T(b);
    for (const [k, dt] of [0, 0.011, 0.022].entries()) playNoise(t + dt, k === 2 ? 0.55 : 0.35, k === 2 ? 0.16 : 0.012, clapFilter, i * 0.031 + k * 0.1);
  });
  // Fill (caixa em semicolcheias antes da frase)
  const fillFilter = ctx.createBiquadFilter();
  fillFilter.type = 'bandpass';
  fillFilter.frequency.value = 1900;
  fillFilter.Q.value = 0.7;
  fillFilter.connect(drumBus);
  plan.events.fill.forEach((b, i) => playNoise(T(b), 0.3 + 0.1 * (i % 4), 0.09, fillFilter, i * 0.021));
  // Crash
  const crashFilter = ctx.createBiquadFilter();
  crashFilter.type = 'highpass';
  crashFilter.frequency.value = 4200;
  crashFilter.connect(drumBus);
  plan.events.crash.forEach((b, i) => playNoise(T(b), 0.3, 1.6, crashFilter, i * 0.05));

  // Baixo
  const bassFilter = ctx.createBiquadFilter();
  bassFilter.type = 'lowpass';
  bassFilter.frequency.value = 420;
  bassFilter.Q.value = 3;
  const bassBus = ctx.createGain();
  bassBus.gain.value = 0.5;
  bassFilter.connect(bassBus).connect(out);
  for (const n of plan.events.bass) {
    const t = T(n.beat);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = mtof(n.midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.8, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.dur * plan.beatSec + 0.05);
    o.connect(g).connect(bassFilter);
    o.start(t);
    o.stop(t + n.dur * plan.beatSec + 0.08);
  }
  // Acordes (pad)
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 1600;
  const padBus = ctx.createGain();
  padBus.gain.value = 0.12;
  padFilter.connect(padBus).connect(out);
  for (const c of plan.events.chord) {
    const t = T(c.beat);
    const dur = c.dur * plan.beatSec;
    for (const m of c.notes) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.5, t + 0.08);
        g.gain.setValueAtTime(0.5, t + dur - 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(padFilter);
        o.start(t);
        o.stop(t + dur + 0.02);
      }
    }
  }

  const buffer = await ctx.startRendering();
  // normaliza para -1 dBFS
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak > 0) {
    const k = 0.89 / peak;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] *= k;
    }
  }
  return buffer;
}

export function trackTitle(plan) {
  return `Faixa de treino · ${plan.bpm.toFixed(1).replace('.', ',')} BPM · ${plan.key.camelot}`;
}
