'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {jsonToExcel, filesToExcel, githubToExcel} = require('..');
const {sheets} = require('../imports.js');

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'json-to-excel-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  return dir;
}

test('package preserves long IDs and uses the selected sheet name and separator', async () => {
  const {bytes, count} = await jsonToExcel('{"orders":[{"id":9007199254740993,"item":{"qty":3}}]}',
    {sheetName: 'Orders', separator: '_'});
  assert.equal(count, 1);
  assert.deepEqual(await sheets(bytes), [{label: 'Orders', data: [['id', 'item_qty'], ['9007199254740993', 3]]}]);
  await assert.rejects(jsonToExcel(), /Provide/);
  await assert.rejects(jsonToExcel([]), /empty/);
  await assert.rejects(jsonToExcel([1], {arrays: 'bad'}), /arrays/);
  await assert.rejects(filesToExcel([]), /input file/);
});

test('one JSON document can export several lists with their own headers', async () => {
  const {bytes, count} = await jsonToExcel({orders: [{id: 1, items: ['a', 'b']}],
    users: [{name: 'Anu'}], empty: []}, {sheets: true, arrays: 'rows'});
  assert.equal(count, 3);
  assert.deepEqual(await sheets(bytes), [
    {label: 'orders', data: [['id', 'items'], [1, 'a'], [1, 'b']]},
    {label: 'users', data: [['name'], ['Anu']]}
  ]);
});

test('CLI exports once and refuses to overwrite an existing workbook', async t => {
  const cwd = temporary(t);
  const cli = (...args) => spawnSync(process.execPath, [require.resolve('../cli.js'), ...args], {cwd, encoding: 'utf8'});
  const input = join(cwd, 'input.json');
  const output = join(cwd, 'report.xlsx');
  writeFileSync(input, '[{"name":"A","tags":["one","two"]}]');
  const run = cli(input, output, '--arrays', 'columns');
  assert.equal(run.status, 0, run.stderr);
  const bytes = readFileSync(output);
  assert.deepEqual((await sheets(bytes))[0].data, [['name', 'tags[0]', 'tags[1]'], ['A', 'one', 'two']]);
  assert.match(cli(input, output).stderr, /already exists/);
  assert.deepEqual(readFileSync(output), bytes);
  assert.match(cli(input, output, '--limit', '5').stderr, /issues or pulls/);
  assert.match(cli('pulls', 'org/repo', output, '--limit', '501').stderr, /1 to 500/);
});

test('mixed batches expand rows with the right source and can split into sheets', async t => {
  const dir = temporary(t);
  const paths = ['a.json', 'b.JSONL', 'c.ndjson'].map(name => join(dir, name));
  writeFileSync(paths[0], '{"items":[{"id":1,"sku":["a","b"]}]}');
  writeFileSync(paths[1], '{"id":2}\n{"id":3}\n');
  writeFileSync(paths[2], '{"id":4}\n');
  const merged = await filesToExcel(paths, {arrays: 'rows'});
  assert.equal(merged.count, 5);
  assert.deepEqual((await sheets(merged.bytes))[0].data.slice(1).map(row => row[0]),
    ['a.json', 'a.json', 'b.JSONL', 'b.JSONL', 'c.ndjson']);
  const split = await filesToExcel(paths, {sheets: true});
  assert.equal(split.count, 4);
  assert.deepEqual((await sheets(split.bytes)).map(sheet => sheet.label), ['a', 'b', 'c']);
  assert.equal((await filesToExcel([paths[1]])).count, 2);
});

test('GitHub export rejects invalid options and keeps headers for zero matches', async () => {
  await assert.rejects(githubToExcel('org/repo', {kind: 'tags'}), /issues or pulls/);
  await assert.rejects(githubToExcel('org/repo', {state: 'merged'}), /open, closed or all/);
  const {count, bytes} = await githubToExcel('org/repo', {kind: 'pulls', request: async () => Response.json([])});
  const [sheet] = await sheets(bytes);
  assert.equal(count, 0);
  assert.equal(sheet.label, 'Pull requests');
  assert.equal(sheet.data.length, 1);
  assert.equal(sheet.data[0][0], 'PR');
});

test('action returns the workbook path and data row count to the next step', async t => {
  const dir = temporary(t);
  const mock = join(dir, 'mock.cjs');
  const output = join(dir, 'output');
  writeFileSync(mock, `global.fetch = async () => Response.json([{number: 42, title: 'Test'}]);`);
  const run = spawnSync(process.execPath, ['--require', mock, require.resolve('../action.js')], {
    encoding: 'utf8', env: {RUNNER_TEMP: dir, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: 'org/repo'}
  });
  assert.equal(run.status, 0, run.stderr);
  const [file, count] = readFileSync(output, 'utf8').trim().split('\n');
  assert.match(file, /^file=.*issues\.xlsx$/);
  assert.equal(count, 'count=1');
  const [sheet] = await sheets(readFileSync(file.slice(5)));
  assert.deepEqual(sheet.data[1].slice(0, 2), [42, 'Test']);
});
