#!/usr/bin/env node
'use strict';

const {writeFile} = require('node:fs/promises');
const {parseArgs} = require('node:util');
const {filesToExcel, githubToExcel} = require('./index.js');

const usage = `json-to-excel-kit input.json [more.jsonl ...] output.xlsx [--arrays json|columns|rows] [--sheets]
json-to-excel-kit issues owner/repo issues.xlsx [--state open|closed|all] [--limit 50]
json-to-excel-kit pulls owner/repo pulls.xlsx [--state open|closed|all] [--limit 50]`;

async function main() {
  const {positionals, values} = parseArgs({
    allowPositionals: true,
    options: {
      help: {type: 'boolean', short: 'h'}, arrays: {type: 'string'}, sheets: {type: 'boolean'},
      state: {type: 'string'}, limit: {type: 'string'}
    }
  });
  if (values.help) return console.log(usage);
  const output = positionals.pop();
  const [kind, repo] = positionals;
  const remote = kind === 'issues' || kind === 'pulls';
  if (!kind || !/\.xlsx$/i.test(output) || (remote && positionals.length !== 2)) throw new Error(usage);
  if (!remote && (values.limit !== undefined || values.state !== undefined)) {
    throw new Error('Use --state and --limit only with issues or pulls.');
  }
  if (remote && (values.arrays !== undefined || values.sheets)) {
    throw new Error('Use --arrays and --sheets only with local files.');
  }
  const {bytes, count} = remote
    ? await githubToExcel(repo, {kind, state: values.state, limit: Number(values.limit ?? 50)})
    : await filesToExcel(positionals, values);
  await writeFile(output, bytes, {flag: 'wx'});
  console.log(`Saved ${count} rows to ${output}`);
}

main().catch(error => {
  console.error(error.code === 'EEXIST' ? 'Output already exists. Choose another filename.' : error.message);
  process.exitCode = 1;
});
