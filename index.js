'use strict';

const {readFile} = require('node:fs/promises');
const {basename, extname} = require('node:path');
const table = require('./table.js');
const github = require('./github.js');
const {create, sheetNames} = require('./workbook.js');

async function workbook(data, sheetName, issueLinks = false) {
  const bytes = await create({...data, sheetName, issueLinks});
  return {bytes, count: data.rows.length};
}

function validateArrays({arrays = 'json'}) {
  if (!['json', 'columns', 'rows'].includes(arrays)) throw new Error('Choose json, columns or rows for arrays.');
}

async function jsonToExcel(input, options = {}) {
  validateArrays(options);
  if (input === undefined) throw new Error('Provide JSON text or data.');
  const data = typeof input === 'string' ? table.parse(input) : input;
  const sources = table.sources(data);
  if (options.sheets) {
    const lists = sources.filter(s => s.path && s.data.length);
    if (lists.length) return tabs(lists.map(s => ({name: s.path.join('.'), data: s.data})), options);
  }
  const [source] = sources;
  return workbook(table.convert(source.data, options), options.sheetName);
}

async function tabs(files, options) {
  const sheets = files.map(({name, data}) => ({sheetName: name, ...table.convert(data, options)}));
  return {bytes: await create({sheets}), count: sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0)};
}

async function filesToExcel(paths, options = {}) {
  if (!Array.isArray(paths) || !paths.length) throw new Error('Provide at least one input file.');
  validateArrays(options);
  const files = [];
  for (const path of paths) {
    const text = await readFile(path, 'utf8');
    const input = /\.(jsonl|ndjson)$/i.test(path) ? table.parseLines(text) : text;
    const name = options.sheets ? basename(path, extname(path)) : basename(path);
    if (paths.length === 1) return jsonToExcel(input, options.sheets ? {...options, sheetName: sheetNames([name])[0]} : options);
    files.push({name, data: typeof input === 'string' ? table.batchData(input) : input});
  }
  if (options.sheets) return tabs(files, options);
  return workbook(table.combine(files, options), options.sheetName);
}

async function githubToExcel(repo, {kind = 'issues', state = 'open', limit = 50, request} = {}) {
  if (!['issues', 'pulls'].includes(kind)) throw new Error('Choose issues or pulls.');
  if (!['open', 'closed', 'all'].includes(state)) throw new Error('Choose open, closed or all.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error('Limit must be an integer from 1 to 500.');
  const {rows} = await github.load(repo, {kind, state, limit, request, signal: AbortSignal.timeout(120000)});
  const data = rows.length ? table.convert(rows) : {columns: github.columns(kind), rows: []};
  return workbook(data, kind === 'pulls' ? 'Pull requests' : 'Issues', true);
}

module.exports = {jsonToExcel, filesToExcel, githubToExcel};
