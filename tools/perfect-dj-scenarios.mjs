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
          if (Math.abs(ph) > 0.004) b.syncTo(a);
        }, 30);
      });
      return readScore(page, 100000);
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
};
