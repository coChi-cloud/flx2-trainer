import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCompatible, neighbors, parseCamelot } from '../src/scoring/camelot.js';

test('parse', () => {
  assert.deepEqual(parseCamelot('8A'), { num: 8, letter: 'A' });
  assert.equal(parseCamelot('13A'), null);
  assert.equal(parseCamelot('x'), null);
});

test('compatibilidade na roda Camelot', () => {
  assert.ok(isCompatible('8A', '8A'));
  assert.ok(isCompatible('8A', '9A'));
  assert.ok(isCompatible('8A', '7A'));
  assert.ok(isCompatible('8A', '8B'));
  assert.ok(isCompatible('12A', '1A'));
  assert.ok(!isCompatible('8A', '9B'));
  assert.ok(!isCompatible('8A', '10A'));
});

test('vizinhos', () => {
  assert.deepEqual(neighbors('1A'), ['1A', '2A', '12A', '1B']);
});
