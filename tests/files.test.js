'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const {read, xlsx} = require('../files.js');
const {sheets} = require('../imports.js');

test('reads the raw JSON document and preserves long IDs', async () => {
  const file = new File(['{"orders":[{"id":9007199254740993}]}'], 'orders.json');
  const progress = [];
  assert.deepEqual(await read(file, p => progress.push(p)), {orders: [{id: '9007199254740993'}]});
  assert.deepEqual(progress, [100]);
  await assert.rejects(read(new File(['{'], 'bad.json')), SyntaxError);
});

test('streams NDJSON across UTF-8 and CRLF boundaries and keeps the last record', async () => {
  const bytes = new TextEncoder().encode('\uFEFF{"name":"मुम्बई"}\r\n \nfalse\n9007199254740993');
  const file = {name: 'sample.NDJSON', size: bytes.length, async *stream() {
    for (const byte of bytes) yield Uint8Array.of(byte);
  }};
  const progress = [];
  assert.deepEqual(await read(file, p => progress.push(p)), [{name: 'मुम्बई'}, false, '9007199254740993']);
  assert.ok(progress.length > 1);
  assert.ok(progress.every((p, i) => Number.isInteger(p) && p > (progress[i - 1] ?? 0)));
  assert.equal(progress.at(-1), 100);
});

test('reports physical line numbers and stops at the Excel data row limit', async () => {
  await assert.rejects(read(new File(['\n{}\n\n{'], 'bad.jsonl')), /line 4/);
  await assert.rejects(read(new File(['0\n'.repeat(1048576)], 'many.jsonl')), /1,048,575/);
});

test('creates readable workbooks from one or more tables', async () => {
  const table = {columns: ['ID'], rows: [['001']]};
  const single = await sheets(await xlsx(table));
  assert.deepEqual(single[0].data, [['ID'], ['001']]);
  const multi = await sheets(await xlsx({sheets: [table, {...table, sheetName: 'Other'}]}));
  assert.deepEqual(multi.map(sheet => sheet.label), ['Data', 'Other']);
});

test('worker reports progress, returns errors and transfers workbook bytes', async () => {
  const events = [];
  const scope = {
    TextDecoder,
    importScripts(...files) {
      assert.deepEqual(files, ['table.js?v=4', 'workbook.js?v=4']);
      scope.JsonTable = require('../table.js');
      scope.XlsxWriter = require('../workbook.js');
    },
    postMessage(data, transfer = []) { events.push(structuredClone(data, {transfer})); }
  };
  runInNewContext(readFileSync(require.resolve('../files.js'), 'utf8'), scope);
  const send = (task, payload) => scope.onmessage({data: {task, payload}});
  await send('read', new File(['0\nfalse'], 'a.jsonl'));
  assert.deepEqual(events.pop().result, [0, false]);
  assert.equal(events.pop().progress, 100);
  await send('read', new File(['oops'], 'bad.jsonl'));
  assert.match(events.pop().error, /line 1/);
  await send('xlsx', {columns: ['id'], rows: [[5]]});
  const [sheet] = await sheets(events.pop().result);
  assert.deepEqual(sheet.data, [['id'], [5]]);
});
