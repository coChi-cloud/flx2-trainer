// Roteiros do "DJ perfeito": um por treino. Cada um recebe a página já aberta no treino
// e devolve a nota final (número). Use window.__flx2 (engine, emitVirtual) para agir.

export const emit = (page, control, value) => page.evaluate(([c, v]) => window.__flx2.emitVirtual({ control: c, action: 'change', value: v }), [control, value]);
export const press = (page, control, shift = false) =>
  page.evaluate(([c, s]) => {
    window.__flx2.emitVirtual({ control: c, action: 'press', shift: s });
    window.__flx2.emitVirtual({ control: c, action: 'release', shift: s });
  }, [control, shift]);
export const until = (page, fn, arg, timeout = 60000) => page.waitForFunction(fn, arg, { timeout, polling: 25 });
export const clickStart = (page, label = 'Começar') => page.click(`#view button:has-text("${label}")`);
export async function readScore(page, timeout = 120000) {
  await until(page, () => document.querySelector('.result .bigstat'), null, timeout);
  return Number((await page.textContent('.result .bigstat')).trim());
}
export async function chooseLevel(page, value) {
  const sel = await page.$('#view select[aria-label="Nível"]');
  if (sel) await sel.selectOption(String(value));
}

// Põe faixas geradas na Biblioteca como se fossem músicas do usuário (grade conferida).
// specs: [{ name, bpm, camelot?, gain? }]
export async function seedOwnTracks(page, specs) {
  await page.evaluate(async (specs) => {
    const { planTrack, renderTrack } = await import('./src/audio/generator.js');
    const { importFiles, updateTrack } = await import('./src/library/tracks.js');
    const wav = (buf) => {
      const n = buf.length;
      const ch = buf.numberOfChannels;
      const sr = buf.sampleRate;
      const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
      const w = (o, str) => [...str].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF');
      dv.setUint32(4, 36 + n * ch * 2, true);
      w(8, 'WAVE');
      w(12, 'fmt ');
      dv.setUint32(16, 16, true);
      dv.setUint16(20, 1, true);
      dv.setUint16(22, ch, true);
      dv.setUint32(24, sr, true);
      dv.setUint32(28, sr * ch * 2, true);
      dv.setUint16(32, ch * 2, true);
      dv.setUint16(34, 16, true);
      w(36, 'data');
      dv.setUint32(40, n * ch * 2, true);
      const chans = [...Array(ch)].map((_, c) => buf.getChannelData(c));
      for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) dv.setInt16(44 + (i * ch + c) * 2, Math.max(-1, Math.min(1, chans[c][i])) * 32767, true);
      return new Blob([dv], { type: 'audio/wav' });
    };
    for (const sp of specs) {
      const plan = planTrack({ bpm: sp.bpm, structure: 'full', camelot: sp.camelot || '8A' });
      const buf = await renderTrack(plan);
      if (sp.gain) for (let c = 0; c < buf.numberOfChannels; c++) buf.getChannelData(c).forEach((v, i, arr) => (arr[i] = v * sp.gain));
      const [r] = await importFiles([new File([wav(buf)], sp.name, { type: 'audio/wav', lastModified: 1 })]);
      await updateTrack(r.meta.id, { gridChecked: true, bpm: sp.bpm, downbeatSec: plan.firstBeatSec });
    }
  }, specs);
}

// ---------- níveis (pasta de músicas) ----------
import { installFakeFolder } from './fake-folder.mjs';

async function conectarPasta(page, tracks) {
  await page.evaluate(() => (location.hash = '#/biblioteca'));
  await page.waitForSelector('#view button:has-text("Conectar a pasta")', { timeout: 15000 });
  await installFakeFolder(page, { tracks });
  await page.click('#view button:has-text("Conectar a pasta")');
  await page.waitForSelector('.group-head', { timeout: 60000 });
}

/** Virada perfeita da faixa do deck `from` para a do deck `to` (no ritmo, na SAÍDA, fader em 32 tempos). */
export function perfectTransition(page, o = {}) {
  return page.evaluate(async ({ from = 1, to = 2, matchTempo = false, swapLows = false, jeito = 1 }) => {
    const f = window.__flx2;
    const e = f.engine;
    const emit = f.emitVirtual;
    const A = e.deck(from);
    const B = e.deck(to);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const beatA = 60 / A.meta.bpm;
    emit({ control: `ch${to}.fader`, action: 'change', value: 0 });
    emit({ control: `ch${from}.fader`, action: 'change', value: 0.8 });
    emit({ control: 'crossfader', action: 'change', value: 0.5 });
    if (swapLows) emit({ control: `ch${to}.low`, action: 'change', value: 0 });
    if (matchTempo) {
      const pct = (A.bpm / B.meta.bpm - 1) * 100;
      emit({ control: `deck${to}.tempo`, action: 'change', value: 0.5 + pct / 16 });
    }
    if (!A.playing) {
      emit({ control: `deck${from}.play`, action: 'press' });
      emit({ control: `deck${from}.play`, action: 'release' });
    }
    const saida = A.meta.cues.find((c) => c.num === 4).t;
    let target = saida;
    if (jeito === 2) target = saida - ((B.meta.firstKickSec - B.position()) / B.rate) * A.rate;
    if (A.position() > target - 0.3) A.seek(Math.max(0, target - 8 * beatA)); // ainda dá tempo de esperar o ponto
    await new Promise((res) => {
      const iv = setInterval(() => {
        if (A.position() >= target - 0.003) {
          clearInterval(iv);
          const c = jeito === 2 ? `deck${to}.play` : `deck${to}.pad1`;
          emit({ control: c, action: 'press' });
          emit({ control: c, action: 'release' });
          res();
        }
      }, 1);
    });
    const t0 = performance.now();
    const dur = (((swapLows ? 16 : 32) * beatA) / A.rate) * 1000;
    while (performance.now() - t0 < dur) {
      emit({ control: `ch${to}.fader`, action: 'change', value: Math.min(0.8, 0.05 + ((performance.now() - t0) / dur) * 0.75) });
      await sleep(60);
    }
    emit({ control: `ch${to}.fader`, action: 'change', value: 0.8 });
    if (swapLows) {
      await new Promise((res) => {
        const iv = setInterval(() => {
          const pp = (((A.phrasePosition() % 32) + 32) % 32);
          if (pp < 0.08 && A.playing) {
            clearInterval(iv);
            emit({ control: `ch${from}.low`, action: 'change', value: 0 });
            emit({ control: `ch${to}.low`, action: 'change', value: 0.5 });
            res();
          }
        }, 1);
      });
      await sleep(1500);
    }
    emit({ control: `ch${from}.fader`, action: 'change', value: 0 });
    if (swapLows) emit({ control: `ch${from}.low`, action: 'change', value: 0.5 });
  }, o);
}

async function nivelScenario(page, nivel, tracks, opts) {
  await conectarPasta(page, tracks);
  await page.evaluate((n) => (location.hash = `#/niveis/${n}/01`), nivel);
  await page.waitForFunction(() => window.__flx2.engine.deck(2)?.loaded && document.querySelector('#view button'), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.click('#view button:has-text("A uma frase antes da SAÍDA")');
  await perfectTransition(page, opts);
  return readScore(page, 30000);
}

export const SCENARIOS = {
  'onde-fica': {
    async run(page) {
      await clickStart(page);
      for (let i = 0; i < 40; i++) {
        if (await page.$('.result')) break;
        const targets = await page.evaluate(() =>
          [...document.querySelectorAll('svg.flx2 .ctl.hl-target')].map((g) => ({ id: g.dataset.id, kind: [...g.classList].find((c) => c.startsWith('kind-')) })),
        );
        if (!targets.length) {
          await page.waitForTimeout(100);
          continue;
        }
        const shift = /SHIFT/.test((await page.textContent('.prompt')) || '');
        for (const t of targets) {
          if (t.kind === 'kind-button' || t.kind === 'kind-pad') await press(page, t.id, shift);
          else if (t.kind === 'kind-jog') await page.evaluate((c) => window.__flx2.emitVirtual({ control: c, action: 'delta', delta: 12 }), t.id);
          else {
            const cur = await page.evaluate((c) => window.__flx2.controlValue?.(c) ?? 0.5, t.id);
            await emit(page, t.id, cur > 0.5 ? 0.05 : 0.95);
          }
        }
        await page.waitForTimeout(650);
      }
      return readScore(page, 5000);
    },
  },
  'conte-a-frase': {
    min: 80,
    async run(page) {
      await page.selectOption('#view select[aria-label="Tamanho da frase"]', '8');
      await clickStart(page);
      await until(page, () => window.__flx2.engine.deck(1)?.playing, null, 20000);
      await page.evaluate(() => {
        const d = window.__flx2.engine.deck(1);
        const done = new Set();
        const tick = () => {
          const b = d.beatPosition();
          const p = Math.floor(b / 8) * 8;
          if (p > 0 && !done.has(p) && b - p < 0.25) {
            done.add(p);
            window.__flx2.emitVirtual({ control: 'deck1.pad1', action: 'press' });
            window.__flx2.emitVirtual({ control: 'deck1.pad1', action: 'release' });
          }
          if (!document.querySelector('.result')) requestAnimationFrame(tick);
        };
        tick();
      });
      return readScore(page, 90000);
    },
  },
  beatmatch: {
    async run(page) {
      await clickStart(page);
      await page.waitForSelector('#view button:has-text("Terminei"):not([disabled])', { timeout: 20000 });
      await page.evaluate(() => {
        const e = window.__flx2.engine;
        e.deck(2).syncTo(e.deck(1));
      });
      await page.waitForTimeout(800);
      await page.click('#view button:has-text("Terminei")');
      return readScore(page, 5000);
    },
  },
  'segura-a-deriva': {
    async run(page) {
      await clickStart(page);
      await until(page, () => window.__flx2.engine.deck(2)?.playing, null, 20000);
      // corrige a deriva na hora e mantém a fase
      await page.evaluate(() => {
        const e = window.__flx2.engine;
        const timer = setInterval(() => {
          const a = e.deck(1);
          const b = e.deck(2);
          if (!b.playing) return clearInterval(timer);
          if (b.drift) b.setDrift(0);
          const ph = ((b.beatPosition() - a.beatPosition()) % 1 + 1.5) % 1 - 0.5;
          if (Math.abs(ph) > 0.004 || Math.abs(b.bpm - a.bpm) > 0.01) b.syncTo(a);
        }, 30);
      });
      return readScore(page, 100000);
    },
  },
  'segura-a-deriva-minhas': {
    route: 'treinos/segura-a-deriva',
    async run(page) {
      await seedOwnTracks(page, [
        { name: 'minha-a.wav', bpm: 124 },
        { name: 'minha-b.wav', bpm: 125.5, camelot: '9A' },
      ]);
      await page.selectOption('#view select[aria-label="Faixas"]', 'minhas');
      return SCENARIOS['segura-a-deriva'].run(page);
    },
  },
  'troca-de-graves': {
    async run(page) {
      await clickStart(page);
      const plan = [[1, 2], [2, 1], [1, 2]];
      for (const [out, inn] of plan) {
        await until(page, () => document.querySelector('.countdown')?.textContent === 'AGORA!');
        await emit(page, `ch${inn}.low`, 0.5);
        await emit(page, `ch${out}.low`, 0);
        await until(page, () => document.querySelector('.countdown')?.textContent !== 'AGORA!');
      }
      return readScore(page, 20000);
    },
  },
  'volume-igual': {
    async run(page) {
      await clickStart(page);
      await page.waitForSelector('#view button:has-text("Terminei"):not([disabled])', { timeout: 20000 });
      const trim = await page.evaluate(() => 20 * Math.log10(window.__flx2.engine.deck(2).input.gain.value / 0.6));
      await emit(page, 'ch2.fader', 0.6 * Math.pow(10, -trim / 40));
      await page.waitForTimeout(200);
      await page.click('#view button:has-text("Terminei")');
      return readScore(page, 5000);
    },
  },
  'volume-igual-minhas': {
    route: 'treinos/volume-igual',
    async run(page) {
      // a faixa B é a A com metade da amplitude: o app precisa medir os −6 dB sozinho
      await seedOwnTracks(page, [
        { name: 'alta.wav', bpm: 124 },
        { name: 'baixa.wav', bpm: 124, gain: 0.5 },
      ]);
      await page.selectOption('#view select[aria-label="Faixas"]', 'minhas');
      await clickStart(page);
      await page.waitForSelector('#view button:has-text("Terminei"):not([disabled])', { timeout: 30000 });
      // diferença real = ganho extra do deck 2 + a diferença das faixas (conhecida: ±6,02 dB conforme a ordem)
      const real = await page.evaluate(() => {
        const e = window.__flx2.engine;
        const trim = 20 * Math.log10(e.deck(2).input.gain.value / 0.6);
        const bIsQuiet = /baixa/.test(e.deck(2).meta.title);
        const aIsQuiet = /baixa/.test(e.deck(1).meta.title);
        return trim + (bIsQuiet === aIsQuiet ? 0 : bIsQuiet ? -6.02 : 6.02);
      });
      await emit(page, 'ch2.fader', 0.6 * Math.pow(10, -real / 40));
      await page.waitForTimeout(200);
      await page.click('#view button:has-text("Terminei")');
      return readScore(page, 5000);
    },
  },
  'transicao-guiada': {
    async run(page) {
      await clickStart(page);
      const at = (n) => until(page, (k) => new RegExp(`Tempo ${k} da mixagem`).test(document.querySelector('.prompt')?.textContent || ''), n, 60000);
      await at(2);
      await emit(page, 'ch2.fader', 0.8);
      await at(16);
      await emit(page, 'ch2.low', 0.5);
      await emit(page, 'ch1.low', 0);
      await at(28);
      await emit(page, 'ch1.fader', 0);
      return readScore(page, 30000);
    },
  },
  'grade-certa': {
    async run(page) {
      await chooseLevel(page, 2);
      await clickStart(page);
      await until(page, () => window.__flx2.debug?.gradeCerta && window.__flx2.engine.deck(1)?.playing, null, 30000);
      const real = await page.evaluate(() => window.__flx2.debug.gradeCerta);
      await page.$eval('#view input[aria-label="BPM"]', (el, v) => {
        el.value = String(v);
        el.dispatchEvent(new Event('change'));
      }, real.bpm);
      // marca o "1" logo depois de um começo de compasso
      await page.evaluate(
        (r) =>
          new Promise((res) => {
            const d = window.__flx2.engine.deck(1);
            const bar = (4 * 60) / r.bpm;
            const tick = () => {
              const pos = d.position();
              const rel = (pos - r.firstBeatSec) / bar;
              if (pos > 2 && rel - Math.floor(rel) < 0.01) {
                window.__flx2.emitVirtual({ control: 'deck1.pad2', action: 'press' });
                window.__flx2.emitVirtual({ control: 'deck1.pad2', action: 'release' });
                res();
              } else requestAnimationFrame(tick);
            };
            tick();
          }),
        real,
      );
      // ajuste fino com os botões de 5 ms
      const marked = await page.evaluate(() => Number(/marcado em ([\d.,]+)/.exec(document.querySelector('#view').innerText)[1].replace(',', '.')));
      const beat = 60 / real.bpm;
      let rel = (marked - real.firstBeatSec) / beat;
      const errSec = (rel - Math.round(rel)) * beat;
      const steps = Math.round(-errSec / 0.005);
      for (let i = 0; i < Math.abs(steps); i++) await page.click(`#view button:has-text("${steps > 0 ? '5 ms ►' : '◄ 5 ms'}")`);
      await page.click('#view button:has-text("Terminei")');
      return readScore(page, 5000);
    },
  },
  'ache-a-secao': {
    async run(page) {
      await chooseLevel(page, 3);
      await clickStart(page);
      await until(page, () => window.__flx2.engine.deck(1)?.playing, null, 30000);
      await page.evaluate(() => {
        const d = window.__flx2.engine.deck(1);
        const plan = [
          [32, 1],
          [64, 2],
          [96, 3],
          [128, 4],
          [160, 5],
        ];
        const done = new Set();
        const tick = () => {
          const b = d.beatPosition();
          for (const [at, pad] of plan) {
            if (!done.has(at) && b >= at && b - at < 0.3) {
              done.add(at);
              window.__flx2.emitVirtual({ control: `deck1.pad${pad}`, action: 'press' });
              window.__flx2.emitVirtual({ control: `deck1.pad${pad}`, action: 'release' });
            }
          }
          if (!document.querySelector('.result')) requestAnimationFrame(tick);
        };
        tick();
      });
      return readScore(page, 150000);
    },
  },
  livre: {
    route: 'livre',
    async run(page) {
      await page.selectOption('#view select[aria-label="Faixa de BPM"]', 'estreita');
      await until(page, () => window.__flx2.engine.deck(1)?.meta?.bpm && window.__flx2.engine.deck(2)?.meta?.bpm, null, 30000);
      await page.click('.deckpanel.d2 button:has-text("Nova faixa gerada")');
      await page.waitForTimeout(2500);
      for (const [c, v] of [['ch1.fader', 0.8], ['ch2.fader', 0], ['crossfader', 0.5], ['ch1.low', 0.5], ['ch2.low', 0], ['ch1.hi', 0.5], ['ch2.hi', 0.5], ['ch1.mid', 0.5], ['ch2.mid', 0.5], ['ch1.cfx', 0.5], ['ch2.cfx', 0.5], ['deck1.tempo', 0.5], ['deck2.tempo', 0.5]]) await emit(page, c, v);
      await page.click('#view button:has-text("Iniciar sessão")');
      await press(page, 'deck1.play');
      // a nova entra no começo da frase 2 do deck 1, em fase e no mesmo BPM
      await page.evaluate(
        () =>
          new Promise((res) => {
            const e = window.__flx2.engine;
            const a = e.deck(1);
            const b = e.deck(2);
            const tick = () => {
              if (a.beatPosition() >= 31.95) {
                b.seek(b.meta.firstBeatSec || 0);
                b.play();
                b.syncTo(a);
                res();
              } else requestAnimationFrame(tick);
            };
            tick();
          }),
      );
      await emit(page, 'ch2.fader', 0.8);
      await until(page, () => window.__flx2.engine.deck(1).beatPosition() >= 47.95, null, 30000);
      await emit(page, 'ch2.low', 0.5);
      await emit(page, 'ch1.low', 0);
      await until(page, () => window.__flx2.engine.deck(1).beatPosition() >= 56, null, 30000);
      await emit(page, 'ch1.fader', 0);
      await page.waitForTimeout(1500);
      await page.click('#view button:has-text("Encerrar sessão")');
      return readScore(page, 5000);
    },
  },
  'transicao-tecnica': {
    async run(page) {
      // o deck 2 começa com 16 tempos de silêncio: a posição dele é o tempo da mixagem
      const mixBeat = (b) => until(page, (x) => window.__flx2.engine.deck(2)?.playing && window.__flx2.engine.deck(2).beatPosition() >= x, b, 60000);
      const hold = (c, on) => page.evaluate(([c, on]) => window.__flx2.emitVirtual({ control: c, action: on ? 'press' : 'release' }), [c, on]);
      const notas = {};
      const runOne = async (tec, script) => {
        await page.selectOption('#view select[aria-label="Técnica"]', tec);
        await clickStart(page);
        try {
          await script();
          notas[tec] = await readScore(page, 60000);
        } catch (e) {
          throw new Error(`${tec}: ${e.message.split('\n')[0]} (tela: ${await page.textContent('.prompt')})`);
        }
      };
      await runOne('blend', async () => {
        await mixBeat(0);
        await emit(page, 'ch2.fader', 0.8);
        await mixBeat(16);
        await emit(page, 'ch2.low', 0.5);
        await emit(page, 'ch1.low', 0);
        await mixBeat(26);
        await emit(page, 'ch1.fader', 0);
      });
      await runOne('filtro', async () => {
        await mixBeat(0);
        await emit(page, 'ch2.fader', 0.8);
        for (let k = 0; k <= 12; k++) {
          await mixBeat(k);
          await emit(page, 'ch1.cfx', 0.5 - 0.0375 * k);
          if (k === 8) {
            await emit(page, 'ch2.low', 0.5);
            await emit(page, 'ch1.low', 0);
          }
        }
        await mixBeat(14);
        await emit(page, 'ch1.fader', 0);
      });
      await runOne('echo', async () => {
        await mixBeat(-2);
        await hold('deck1.pad2', true);
        await mixBeat(0);
        await emit(page, 'ch1.fader', 0);
        await emit(page, 'ch2.fader', 0.8);
        await mixBeat(1);
        await hold('deck1.pad2', false);
      });
      await runOne('loop', async () => {
        await mixBeat(-7.98);
        await press(page, 'deck1.pad5');
        await mixBeat(0);
        await emit(page, 'ch1.fader', 0);
        await emit(page, 'ch2.fader', 0.8);
      });
      console.log('   ', JSON.stringify(notas));
      return Math.min(...Object.values(notas));
    },
  },
  'hotcue-no-tempo': {
    async run(page) {
      await clickStart(page);
      await page.evaluate(async () => {
        const { heardTime } = await import('./src/audio/timing.js');
        const e = window.__flx2.engine;
        await new Promise((res) => {
          let last = null;
          const tick = () => {
            if (document.querySelector('.result')) return res();
            const a = window.__flx2.debug?.alvo;
            if (a && a.ctxTime !== last && heardTime(e.ctx, performance.now()) >= a.ctxTime) {
              last = a.ctxTime;
              window.__flx2.emitVirtual({ control: `deck1.pad${a.pad}`, action: 'press' });
              window.__flx2.emitVirtual({ control: `deck1.pad${a.pad}`, action: 'release' });
            }
            setTimeout(tick, 1);
          };
          tick();
        });
      });
      return readScore(page, 5000);
    },
  },
  'loop-no-tempo': {
    async run(page) {
      await clickStart(page);
      await page.evaluate(async () => {
        const { heardTime } = await import('./src/audio/timing.js');
        const e = window.__flx2.engine;
        await new Promise((res) => {
          let last = null;
          const tick = () => {
            if (document.querySelector('.result')) return res();
            const a = window.__flx2.debug?.alvo;
            if (a && a.ctxTime !== last && heardTime(e.ctx, performance.now()) >= a.ctxTime) {
              last = a.ctxTime;
              window.__flx2.emitVirtual({ control: `deck1.pad${a.pad}`, action: 'press' });
              window.__flx2.emitVirtual({ control: `deck1.pad${a.pad}`, action: 'release' });
            }
            setTimeout(tick, 1);
          };
          tick();
        });
      });
      return readScore(page, 5000);
    },
  },
  'combina-ou-briga': {
    async run(page) {
      await clickStart(page);
      for (let i = 0; i < 10; i++) {
        await until(page, () => window.__flx2.debug?.par && !document.querySelector('.answers button[disabled]'), null, 20000);
        const combina = await page.evaluate(() => window.__flx2.debug.par.combina);
        await press(page, combina ? 'deck1.pad1' : 'deck1.pad2');
        if (i < 9) {
          await page.click('.answers button:has-text("Próxima")');
          await page.waitForTimeout(200);
        }
      }
      return readScore(page, 5000);
    },
  },
  'camelot-rapido': {
    async run(page) {
      await clickStart(page);
      for (let i = 0; i < 12; i++) {
        await until(page, () => window.__flx2.debug?.pergunta && document.querySelectorAll('.answers button:not([disabled])').length > 0, null, 20000);
        const k = await page.evaluate(() => window.__flx2.debug.pergunta.certa);
        await page.click(`.answers button >> nth=${k}`);
        await page.waitForTimeout(950);
      }
      return readScore(page, 5000);
    },
  },
  'monte-a-ordem': {
    async run(page) {
      await chooseLevel(page, 3);
      await clickStart(page);
      const target = await page.evaluate(async () => {
        const { suggestOrder } = await import('./src/scoring/set.js');
        return suggestOrder(window.__flx2.debug.monte.slice()).map((t) => t.titulo);
      });
      for (let i = 0; i < target.length; i++) {
        let j = await page.evaluate((t) => window.__flx2.debug.monte.findIndex((x) => x.titulo === t), target[i]);
        while (j > i) {
          await page.click(`#view button[aria-label="Subir ${target[i]}"]`);
          j--;
        }
      }
      await page.click('#view button:has-text("Terminei")');
      return readScore(page, 5000);
    },
  },
  'nivel-1': {
    route: 'biblioteca',
    run: (page) =>
      nivelScenario(page, 1, [
        { rel: 'Nivel 1 - Mesmo BPM/01A - 124 - Teste - Um A.wav', bpm: 124, cueShiftMs: 52 },
        { rel: 'Nivel 1 - Mesmo BPM/01B - 124 - Teste - Um B.wav', bpm: 124, camelot: '9A', cueShiftMs: -24 },
      ]),
  },
  'nivel-2': {
    route: 'biblioteca',
    run: (page) =>
      nivelScenario(
        page,
        2,
        [
          { rel: 'Nivel 2 - Acertar o BPM/01A - 124 - Teste - Dois A.wav', bpm: 124 },
          { rel: 'Nivel 2 - Acertar o BPM/01B - 127 - Teste - Dois B.wav', bpm: 127, camelot: '9A' },
        ],
        { matchTempo: true },
      ),
  },
  'nivel-3': {
    route: 'biblioteca',
    run: (page) =>
      nivelScenario(
        page,
        3,
        [
          { rel: 'Nivel 3 - Trocar o grave/01A - 125 - Teste - Tres A.wav', bpm: 125 },
          { rel: 'Nivel 3 - Trocar o grave/01B - 125 - Teste - Tres B.wav', bpm: 125, camelot: '7A' },
        ],
        { swapLows: true },
      ),
  },
  'nivel-4': {
    route: 'biblioteca',
    run: (page) =>
      nivelScenario(
        page,
        4,
        [
          { rel: 'Nivel 4 - Entrada sem batida/01A - 126 - Teste - Quatro A.wav', bpm: 126 },
          { rel: 'Nivel 4 - Entrada sem batida/01B - 126 - Teste - Quatro B.wav', bpm: 126, introSemBumbo: true },
        ],
        { jeito: 2 },
      ),
  },
  'nivel-5': {
    route: 'biblioteca',
    async run(page) {
      await conectarPasta(page, [
        { rel: 'Nivel 5 - Set completo/01 - 124 - Teste - Set Um.wav', bpm: 124 },
        { rel: 'Nivel 5 - Set completo/02 - 124 - Teste - Set Dois.wav', bpm: 124, camelot: '9A' },
        { rel: 'Nivel 5 - Set completo/03 - 125 - Teste - Set Tres.wav', bpm: 125 },
      ]);
      await page.evaluate(() => (location.hash = '#/niveis/5/set'));
      await page.waitForFunction(() => window.__flx2.engine.deck(2)?.loaded, null, { timeout: 30000 });
      await page.evaluate(() => {
        const d = window.__flx2.engine.deck(1);
        d.seek(d.meta.cues.find((c) => c.num === 4).t - 16 * (60 / d.meta.bpm));
      });
      await perfectTransition(page, { from: 1, to: 2, swapLows: true });
      // o app carrega a 3ª no deck 1 quando ele sai da pista
      await page.waitForFunction(() => window.__flx2.engine.deck(1).meta?.title?.includes('Set Tres'), null, { timeout: 20000 });
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        const d = window.__flx2.engine.deck(2);
        d.seek(d.meta.cues.find((c) => c.num === 4).t - 16 * (60 / d.meta.bpm));
      });
      await perfectTransition(page, { from: 2, to: 1, matchTempo: true, swapLows: true });
      await page.waitForTimeout(1200);
      await page.click('#view button:has-text("Terminei o set")');
      return readScore(page, 20000);
    },
  },
};
