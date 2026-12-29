'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {parse, sources, convert} = require('../table.js');

test('accepts a BOM and preserves long IDs without altering quoted text', () => {
  const data = parse('\uFEFF{"id":9007199254740993,"zip":"00123","text":"x \\"1234567890123456\\"","price":5.25}');
  assert.deepEqual(data, {id:'9007199254740993', zip:'00123', text:'x "1234567890123456"', price:5.25});
});

test('rejects malformed JSON and empty tables', () => {
  for (const input of ['', '{"id":1,}', '[01]', '[12345678901234567x]']) {
    assert.throws(() => parse(input));
  }
  assert.throws(() => convert([]));
});

test('auto-selects the original countries array and offers all data sources', () => {
  const original = require('../sample.json');
  assert.deepEqual(sources(original)[0].data, original.countries);
  const value = {users:[{id:1}], orders:[{total:12}]};
  const options = sources(value).map(option => option.data);
  for (const expected of [value.users, value.orders, value]) {
    assert.ok(options.some(data => JSON.stringify(data) === JSON.stringify(expected)));
  }
});

test('aligns heterogeneous records and keeps false, zero and empty strings', () => {
  const {columns, rows} = convert([{a:{b:0}, ok:false}, {ok:true, note:''}]);
  assert.deepEqual(columns, ['a.b', 'ok', 'note']);
  assert.deepEqual(rows.map(row => Array.from(row, cell => cell ?? null)),
    [[0, false, null], [null, true, '']]);
});

test('can keep nested lists as JSON or expand them into numbered columns', () => {
  const value = {info:{items:[{cost:1.5}, {cost:2}]}};
  const compact = convert(value);
  assert.deepEqual(compact.columns, ['info.items']);
  assert.deepEqual(JSON.parse(compact.rows[0][0]), value.info.items);
  const expanded = convert(value, {arrays:'columns', separator:'_'});
  assert.deepEqual(expanded.columns, ['info_items[0]_cost', 'info_items[1]_cost']);
  assert.deepEqual(expanded.rows, [[1.5, 2]]);
});

test('row expansion repeats parents, aligns sibling arrays and keeps empty parents', () => {
  const input = [
    {id: 1, items: [{sku: 'A', tags: [1, 2]}, {sku: 'B'}], info: {qty: [2]}},
    {id: 2, items: [], info: {qty: []}}
  ];
  const {columns, rows} = convert(input, {arrays: 'rows'});
  assert.deepEqual(columns, ['id', 'items.sku', 'items.tags', 'info.qty']);
  assert.deepEqual(rows.map(row => Array.from(row, v => v ?? null)),
    [[1, 'A', '[1,2]', 2], [1, 'B', null, null], [2, null, null, null]]);
});

test('JSON Lines preserves long IDs and reports original line numbers', () => {
  const {parseLines} = require('../table.js');
  assert.deepEqual(parseLines('\uFEFF{"id":9007199254740993}\r\n\nfalse\n'), [{id:'9007199254740993'}, false]);
  assert.throws(() => parseLines('{"id":1}\n\n{bad}'), /line 3/);
});

test('disambiguates literal and nested paths across differently ordered rows', () => {
  const {columns, rows} = convert([{'a.b':1, a:{b:2}}, {a:{b:4}, 'a.b':3}]);
  assert.equal(columns.length, 2);
  assert.equal(new Set(columns).size, 2);
  assert.deepEqual(rows[0].slice().sort(), [1, 2]);
  assert.deepEqual(rows[1], rows[0].map(n => n + 2));
});

test('treats reserved keys, markup and formula-like strings as data', () => {
  const {columns, rows} = convert(parse('{"__proto__":"=1+1","constructor":"<b>हिन्दी</b>"}'));
  assert.deepEqual(columns, ['__proto__', 'constructor']);
  assert.deepEqual(rows, [['=1+1', '<b>हिन्दी</b>']]);
});
