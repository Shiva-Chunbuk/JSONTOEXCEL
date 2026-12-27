'use strict';

// Preserve the original `node 234.js` example and share the browser's converter.
const {readFile, writeFile} = require('node:fs/promises');
const {resolve} = require('node:path');
const {parse, sources, convert} = require('./table.js');
const {create} = require('./workbook.js');

async function main([input = 'sample.json', output = 'output.xlsx']) {
  if (!/\.xlsx$/i.test(output) || resolve(input) === resolve(output)) {
    throw new Error('Choose a separate .xlsx file for the output.');
  }
  const data = parse(await readFile(input, 'utf8'));
  const [source] = sources(data);
  const sheetName = source.data === data?.countries ? 'Countries' : 'Data';
  const table = convert(source.data);
  await writeFile(output, await create({...table, sheetName}));
  console.log(`Saved ${table.rows.length} rows from ${source.label} to ${output}`);
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
