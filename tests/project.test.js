// Checagens do projeto: imports existem, aulas existem, placeholders de versão presentes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRICULUM } from '../src/lessons/index.js';
import { CONTROLS, VIEW } from '../src/controls.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test('todo import relativo em src/ aponta para um arquivo que existe', () => {
  for (const file of walk(join(root, 'src')).filter((f) => f.endsWith('.js'))) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:import|from)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = resolve(dirname(file), m[1]);
      assert.ok(existsSync(target), `${file.replace(root, '')} importa ${m[1]} que não existe`);
    }
  }
});

test('arquivos das aulas existem', () => {
  for (const l of CURRICULUM.filter((x) => x.file)) assert.ok(existsSync(join(root, l.file)), l.file);
});

test('placeholders de versão presentes para o deploy', () => {
  assert.match(readFileSync(join(root, 'sw.js'), 'utf8'), /__VERSION__/);
  assert.match(readFileSync(join(root, 'version.json'), 'utf8'), /__VERSION__/);
});

test('controles: ids únicos e dentro da área da FLX2', () => {
  const ids = new Set();
  for (const c of CONTROLS) {
    assert.ok(!ids.has(c.id), `id repetido: ${c.id}`);
    ids.add(c.id);
    assert.ok(c.x > VIEW.x && c.x < VIEW.x + VIEW.w && c.y > 0 && c.y < VIEW.h, `${c.id} fora da área`);
    if (!c.side) assert.ok(c.x > 0 && c.x < VIEW.bodyW, `${c.id} fora do corpo`);
    assert.ok(c.nome && c.funcao, `${c.id} sem nome/função`);
  }
  assert.equal(CONTROLS.filter((c) => c.kind === 'pad').length, 16);
});

test('layout segue o desenho do manual: deck 2 = deck 1 deslocado, TEMPO à direita de cada deck', () => {
  const get = (id) => CONTROLS.find((c) => c.id === id);
  for (const part of ['jog', 'tempo', 'cue', 'play', 'sync', 'shift', 'pad1', 'pad8']) {
    assert.equal(get(`deck2.${part}`).x - get(`deck1.${part}`).x, 625, part);
    assert.equal(get(`deck2.${part}`).y, get(`deck1.${part}`).y, part);
  }
  for (const n of [1, 2]) {
    assert.ok(get(`deck${n}.tempo`).x > get(`deck${n}.pad4`).x, 'TEMPO fica à direita dos pads');
    assert.ok(get(`deck${n}.cue`).y < get(`deck${n}.play`).y, 'CUE acima do PLAY');
  }
  assert.ok(get('ch1.hi').y < get('ch1.mid').y && get('ch1.mid').y < get('ch1.low').y && get('ch1.low').y < get('ch1.cfx').y);
  assert.ok(get('smartfader').y > get('ch1.fader').y && get('crossfader').y > get('smartfader').y);
});

test('caminhos do index.html são relativos (GitHub Pages em subpasta)', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)) assert.ok(!m[1].startsWith('/'), `caminho absoluto: ${m[1]}`);
});
