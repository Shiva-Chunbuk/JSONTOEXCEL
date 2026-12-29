'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {prepare, profile, compare, merge} = require('../transform.js');

test('selects, orders and renames fields before cleaning and removing duplicates', () => {
  const table = {columns: ['id', 'label', 'skip'], rows: [
    [0, ' no ', 2], [0, 'no', 3], [false, 'yes', 0], [null, ' ', 4], [, null, 9]
  ]};
  const original = structuredClone(table);
  const mapping = [{from: 'label', to: 'Answer'}, {from: 'id', to: 'ID'}];
  assert.deepEqual(prepare(table, {mapping, trim: true, removeEmpty: true, dedupe: true}), {
    columns: ['Answer', 'ID'], rows: [['no', 0], ['yes', false]]
  });
  assert.deepEqual(prepare(table), original);
  assert.deepEqual(table, original);
});

test('rejects missing, repeated and blank column mappings', () => {
  const table = {columns: ['a', 'b'], rows: []};
  const a = {from: 'a', to: 'x'};
  for (const mapping of [[], [null], [{from: 'c', to: 'z'}], [{from: 'a', to: ' '}],
    [a, {from: 'a', to: 'y'}], [a, {from: 'b', to: ' x '}]]) {
    assert.throws(() => prepare(table, {mapping}), /column/i);
  }
});

test('profiles sparse rows, dates and falsy values and counts only repeated copies', () => {
  const d = new Date('2026-01-01');
  const table = {columns: ['value', 'when'], rows: [
    [0, d], [0, new Date(d)], [0, d], [false], ['0', null], [, ' '], [null, null]
  ]};
  assert.deepEqual(profile(table), {duplicates: 2, empty: 2, columns: [
    {name: 'value', missing: 2, unique: 3, types: ['number', 'boolean', 'string']},
    {name: 'when', missing: 4, unique: 1, types: ['date']}
  ]});
  assert.equal(prepare(table, {dedupe: true}).rows.length, 5);
});

test('compares by different key names, preserving leading zeros and ignoring row order', () => {
  const left = {columns: ['id', 'score'], rows: [[1, 20], [0, 4], ['001', 7]]};
  const right = {columns: ['score', 'key', 'ok'], rows: [['4', '0'], [22, '1', false], [0, '2', true]]};
  assert.deepEqual(compare(left, right, 'id', 'key'), {
    columns: ['Status', 'id', 'Changed fields', 'Before score', 'After score', 'Before ok', 'After ok'],
    rows: [
      ['Modified', 1, 'score, ok', 20, 22, null, false],
      ['Removed', '001', '', 7, null, null, null],
      ['Added', '2', '', null, 0, null, true]
    ],
    stats: {added: 1, removed: 1, modified: 1, unchanged: 1}
  });
});

test('rejects unknown, empty or repeated comparison keys on either side', () => {
  const ok = {columns: ['id'], rows: [[1]]};
  assert.throws(() => compare(ok, ok, 'other'), /Unknown/);
  for (const rows of [[[1], ['1']], [[null]], [[]], [['  ']]]) {
    const bad = {...ok, rows};
    assert.throws(() => compare(ok, bad, 'id'), /Duplicate|Empty/);
    assert.throws(() => compare(bad, ok, 'id'), /Duplicate|Empty/);
  }
  assert.equal(compare(ok, ok, 'id').rows.length, 0);
});

test('joins repeated IDs, keeps unmatched keys and never matches blank cells', () => {
  const left = {columns: ['id', 'name'], rows: [[1, 'A'], ['001', 'B'], [null, 'C'], [1, 'D']]};
  const right = {columns: ['name', 'key'], rows: [['a', '1'], ['b', 1], ['c', null], ['d', 2]]};
  const joined = merge(left, right, 'id', 'key');
  assert.deepEqual(joined.columns, ['id', 'name', 'name (right)']);
  assert.deepEqual(joined.rows, [
    [1, 'A', 'a'], [1, 'A', 'b'], ['001', 'B', null], [null, 'C', null], [1, 'D', 'a'], [1, 'D', 'b']
  ]);
  assert.deepEqual(merge(left, right, 'id', 'key', 'inner').rows, joined.rows.filter(row => row[2]));
  assert.deepEqual(merge(left, right, 'id', 'key', 'full').rows,
    [...joined.rows, [null, null, 'c'], [2, null, 'd']]);
  assert.throws(() => merge(left, right, 'id', 'key', 'bad'), /join/);
});

test('protects generated headers from user field names and avoids key collisions', () => {
  const t = {columns: ['Status', '__proto__', '__proto__ (right)'], rows: [['__proto__', 1, 2]]};
  for (const result of [merge(t, t, 'Status'), compare(t, t, 'Status')]) {
    assert.equal(result.columns.length, new Set(result.columns).size);
  }
});

test('rejects excessive Excel dimensions before materializing the output', () => {
  const wide = {columns: Array.from({length: 8193}, (_, i) => String(i)), rows: []};
  const many = {columns: ['id'], rows: Array(1024).fill([1])};
  assert.throws(() => compare(wide, wide, '0'), /16,384/);
  assert.throws(() => merge(wide, wide, '0'), /16,384/);
  assert.throws(() => merge(many, many, 'id'), /1,048,575/);
});
