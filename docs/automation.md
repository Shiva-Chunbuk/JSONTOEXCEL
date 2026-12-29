# Command line and GitHub Action

Use Node.js 22 or newer. The CLI and Node API share the browser's JSON parser and Excel writer. They have no runtime dependencies.

## Convert files

Run these commands from the repository. Pick a new output path each time. The CLI never replaces an existing file.

```sh
node cli.js sample.json countries.xlsx
node cli.js orders.jsonl returns.ndjson combined.xlsx --arrays rows
node cli.js orders.jsonl returns.ndjson tabs.xlsx --sheets
node cli.js issues pandas-dev/pandas issues.xlsx --state open --limit 10
node cli.js pulls pandas-dev/pandas pulls.xlsx --state all --limit 10
```

- JSON files use the first suggested table for a single input. JSON Lines files (`.jsonl`, `.ndjson`) need one complete JSON value per nonblank line.
- Multiple inputs share a sheet with a **Source file** column. Pass `--sheets` for a separate tab per file. With a single JSON object this flag gives each nonempty list a separate tab.
- `--arrays json` keeps nested lists in one cell. `columns` adds indexed fields. `rows` repeats the parent fields and aligns sibling lists by index.
- Local conversion works offline. Only the GitHub commands and Action call GitHub's public API. They use no access token. Public API rate limits apply.

## Use the npm package

Install the tagged release with `npm install github:Shiva-Chunbuk/JSONTOEXCEL#v1.0.0`. Then run `npx json-to-excel-kit orders.json orders.xlsx`.

From the repository, run `npm pack`. In a separate project, install the resulting tarball using its local path. The CLI is also available through the project's `node_modules/.bin` directory.

```sh
npm install --offline --no-audit --no-fund ./json-to-excel-kit-1.0.0.tgz
npx --offline json-to-excel-kit orders.json orders.xlsx
```

Each function returns a promise for `{bytes, count}`. The row count excludes headers and includes all sheets. Pass raw JSON text to preserve numeric IDs longer than 15 digits.

```js
const {writeFile} = require('node:fs/promises');
const {jsonToExcel, filesToExcel, githubToExcel} = require('json-to-excel-kit');

async function exportOrders() {
  const {bytes, count} = await jsonToExcel([{id: '001', items: ['Pen', 'Book']}],
    {sheetName: 'Orders', arrays: 'rows'});
  await writeFile('orders.xlsx', bytes, {flag: 'wx'});
  console.log(count); // 2
}

exportOrders().catch(console.error);
```

Use `filesToExcel(['a.json', 'b.jsonl'], {sheets: true})` to read files or `githubToExcel('pandas-dev/pandas', {kind: 'pulls', limit: 10})` to read a public repository.

## Manual GitHub Action

Save this example as `.github/workflows/report.yml` on the default branch of a public repository to enable **Run workflow**. It has no schedule, artifact upload or cache.

```yaml
name: Check Excel export
on: workflow_dispatch
permissions:
  contents: read
jobs:
  report:
    if: github.event.repository.visibility == 'public'
    runs-on: ubuntu-latest
    steps:
      - id: export
        uses: Shiva-Chunbuk/JSONTOEXCEL@v1.0.0
        with:
          repository: pandas-dev/pandas
          kind: issues
          state: open
          limit: '10'
      - name: Verify workbook
        env:
          REPORT: ${{ steps.export.outputs.file }}
          ROWS: ${{ steps.export.outputs.count }}
        run: |
          unzip -tq "$REPORT"
          echo "Exported $ROWS rows." >> "$GITHUB_STEP_SUMMARY"
```

The Action accepts a public `repository` (defaults to the current repository), `kind` (`issues` or `pulls`), `state` (`open`, `closed` or `all`) and `limit` (1–500, default 50). A closed pull request can be merged. Empty results produce a header-only sheet.

The `file` output is a temporary path for later steps in the same job. The `count` output is the number of exported records. For a workbook you can keep, run the CLI locally.
