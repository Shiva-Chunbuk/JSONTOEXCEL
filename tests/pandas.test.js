'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const {generate} = require('../pandas.js');
const {convert, parse, parseLines} = require('../table.js');
const {prepare} = require('../transform.js');
const {sheets} = require('../imports.js');

test('exports options alone and keeps quotes in field names inside JSON', () => {
  const from = "'''\\nprint(123)\\'''";
  const config = {mapping: [{from, to: ' id ', extra: 'SECRET'}], rows: [['SECRET']]};
  const options = {sheets: [{config, path: [from], data: 'SECRET'}], rows: ['SECRET']};
  const code = generate(options);
  assert.ok(!code.includes('SECRET'));
  const settings = JSON.parse(code.match(/json\.loads\(r'''([^']+)'''\)/)[1]);
  assert.deepEqual(settings.sheets[0].mapping, [[from, 'id']]);
  assert.deepEqual(settings.sheets[0].path, [from]);
  const context = {XlsxWriter: require('../workbook.js')};
  vm.runInNewContext(fs.readFileSync(require.resolve('../pandas.js'), 'utf8'), context);
  assert.equal(context.PandasScript.generate(options), code);
});

const python = process.env.PYTHON;
test('runs the downloaded converter and matches the web preview', {
  skip: !python && 'Set PYTHON to an interpreter with pandas and openpyxl.'
}, async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'json-excel-'));
  t.after(() => {
    for (const file of fs.readdirSync(cwd)) fs.unlinkSync(path.join(cwd, file));
    fs.rmdirSync(cwd);
  });
  const config = {trim: true, removeEmpty: true, dedupe: true,
    mapping: [{from: 'label', to: '=title'}, {from: 'id', to: 'ID'}]};
  const tasks = [
    {arrays: 'json', extension: 'json', text: JSON.stringify(require('../sample.json')),
      sheets: [{path: ['countries'], sheetName: 'Countries'}]},
    {
      arrays: 'rows', extension: 'json',
      sheets: [{path: ['data', 'sales'], sheetName: 'Sales'}, {path: ["a'''b"], sheetName: 'List', config}],
      text: `{"data":{"sales":[
        {"id":1,"items":[{"cost":5,"tags":["a","b"]},{"cost":2}],"ref":["A"]},
        {"id":2,"items":[],"ref":["B","C"]} ]},
        "a'''b":[{"id":9007199254740993,"label":" =1+1 "},{"id":0,"label":"ok"},
        {"id":false,"label":"ok"},{"id":0,"label":" ok "},{"label":"  "}]}`
    },
    {arrays: 'columns', extension: 'jsonl', text: '{"a_b": 1, "a":{"b":[1,2]}}\n\n{"a":{"b":[3]}}'},
    {arrays: 'json', extension: 'ndjson', text: '{"a_b": 1, "a":{"b":["भारत",true]}}\n{"a":{"b":[3]}}'}
  ];
  for (const {arrays, extension, text, sheets: selected = [{path: [], sheetName: 'Data'}]} of tasks) {
    const input = 'input.' + extension;
    const options = {separator: '_', arrays, sheets: selected};
    fs.writeFileSync(path.join(cwd, 'convert.py'), generate(options));
    fs.writeFileSync(path.join(cwd, input), '\uFEFF' + text);
    const run = spawnSync(python, ['convert.py', input, 'output.xlsx'], {cwd, encoding: 'utf8'});
    assert.equal(run.status, 0, run.stderr || run.error?.message);
    const data = extension === 'json' ? parse(text) : parseLines(text);
    const expected = selected.map(({path, sheetName, config}) => {
      const records = path.reduce((value, key) => value[key], data);
      const {columns, rows} = prepare(convert(records, options), config);
      return {label: sheetName, data: [columns, ...rows.map(row => Array.from(row, value => value ?? null))]};
    });
    assert.deepEqual(await sheets(fs.readFileSync(path.join(cwd, 'output.xlsx'))), expected);
  }
});
