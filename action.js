'use strict';

const {appendFile, mkdtemp, writeFile} = require('node:fs/promises');
const {join} = require('node:path');
const {githubToExcel} = require('./index.js');

async function run() {
  const {INPUT_REPOSITORY = process.env.GITHUB_REPOSITORY, INPUT_KIND = 'issues', INPUT_STATE,
    INPUT_LIMIT = '50', RUNNER_TEMP, GITHUB_OUTPUT} = process.env;
  if (!RUNNER_TEMP || !GITHUB_OUTPUT) throw new Error('This action requires RUNNER_TEMP and GITHUB_OUTPUT.');
  const {bytes, count} = await githubToExcel(INPUT_REPOSITORY, {
    kind: INPUT_KIND, state: INPUT_STATE, limit: Number(INPUT_LIMIT)
  });
  const dir = await mkdtemp(join(RUNNER_TEMP, 'json-to-excel-'));
  const file = join(dir, INPUT_KIND + '.xlsx');
  await writeFile(file, bytes);
  await appendFile(GITHUB_OUTPUT, `file=${file}\ncount=${count}\n`);
  console.log(`Exported ${count} ${INPUT_KIND} to ${file}`);
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
