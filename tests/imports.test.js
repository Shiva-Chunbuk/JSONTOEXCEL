'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readCsv, records, sheets} = require('../imports.js');
const {combine, batchData} = require('../table.js');
const {create} = require('../workbook.js');

test('CSV keeps leading zeros, quoted newlines, commas, escaped quotes and Unicode', () => {
  const csv = '\uFEFFid,name,note\r\n001,"Doe, Jane","A ""quote""\r\nहिन्दी"\r\n';
  assert.deepEqual(records(readCsv(csv)), [{id:'001', name:'Doe, Jane', note:'A "quote"\r\nहिन्दी'}]);
});

test('reads common delimiters and single columns without changing types', () => {
  for (const d of [',', ';', '\t', '|']) {
    assert.deepEqual(records(readCsv('a' + d + 'b\n0' + d + 'false')), [{a:'0', b:'false'}]);
  }
  assert.deepEqual(records(readCsv('sku\n001\n\n010')), [{sku:'001'}, {sku:'010'}]);
});

test('handles empty, duplicate and reserved headers without overwriting fields', () => {
  const rows = records([[], ['id', 'id', '', '__proto__'], [0, false, null, 'ok'], [1]]);
  assert.deepEqual(rows[0], {id:0, 'id (2)':false, 'Column 3':null, ['__proto__']:'ok'});
  assert.equal(rows[1]['id (2)'], null);
  assert.equal(Object.getPrototypeOf(rows[0]), Object.prototype);
});

test('rejects broken quotes, extra fields, empty sheets and invalid workbooks', async () => {
  assert.throws(() => readCsv('a,b\n1,"oops'), /quote/i);
  assert.throws(() => records(readCsv('a,b\n1,2,3')), /more fields/);
  assert.throws(() => records([['header']]), /data row/);
  await assert.rejects(sheets(new Uint8Array([1, 2, 3])));
});

test('round-trips typed values and literal strings through a real XLSX file', async () => {
  const bytes = await create({sheetName:'Sales', columns:['id', 'qty', 'paid', 'note', 'city'],
    rows:[['001', 0, false, '=1+1', ' दिल्ली '], ['002', 42, true, null, null]]});
  const [sheet] = await sheets(bytes);
  assert.equal(sheet.label, 'Sales');
  assert.deepEqual(records(sheet.data), [
    {id:'001', qty:0, paid:false, note:'=1+1', city:' दिल्ली '},
    {id:'002', qty:42, paid:true, note:null, city:null}
  ]);
});

test('combines different JSON shapes and preserves the source and long IDs', async () => {
  const table = combine([
    {name:'a.json', data:batchData('{"orders":[{"Source file":"own","id":9007199254740993}]}')},
    {name:'b.json', data:[{user:{id:0}}, {id:1}]}
  ], {separator:'_'});
  assert.deepEqual(table.columns, ['Source file (2)', 'Source file', 'id', 'user_id']);
  const [sheet] = await sheets(await create(table));
  assert.deepEqual(sheet.data.slice(1), [
    ['a.json', 'own', '9007199254740993', null],
    ['b.json', null, null, 0],
    ['b.json', null, 1, null]
  ]);
  assert.throws(() => combine([{name:'empty.json', data:[]}]), /empty.json/);
  assert.deepEqual(batchData('{"orders":[1],"returns":[2]}'), {orders:[1],returns:[2]});
});
