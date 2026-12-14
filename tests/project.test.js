// Checagens do projeto: imports existem, aulas existem, placeholders de versão presentes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRICULUM } from '../src/lessons/index.js';
import { CONTROLS } from '../src/controls.js';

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
    assert.ok(c.x > 0 && c.x < 1000 && c.y > 0 && c.y < 600, `${c.id} fora da área`);
    assert.ok(c.nome && c.funcao, `${c.id} sem nome/função`);
  }
  assert.equal(CONTROLS.filter((c) => c.kind === 'pad').length, 16);
});

test('caminhos do index.html são relativos (GitHub Pages em subpasta)', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)) assert.ok(!m[1].startsWith('/'), `caminho absoluto: ${m[1]}`);
});
