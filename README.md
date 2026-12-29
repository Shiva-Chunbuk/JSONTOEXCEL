# JSON to Excel

[![npm version](https://img.shields.io/npm/v/json-to-excel-kit?logo=npm&color=cb3837)](https://www.npmjs.com/package/json-to-excel-kit)
[![View npm downloads](https://img.shields.io/badge/npm_downloads-view_stats-168454)](https://www.npmjs.com/package/json-to-excel-kit?activeTab=versions)
[![GitHub Marketplace](https://img.shields.io/badge/GitHub_Marketplace-Action-2563eb?logo=github)](https://github.com/marketplace/actions/github-issues-and-pull-requests-to-excel)

[Open the converter](https://shiva-chunbuk.github.io/JSONTOEXCEL/) to turn JSON or JSON Lines into Excel, compare two files or join tables by ID. Files stay in your browser. No sign-up or API key is required.

## Quick start with npm

Use Node.js 22 or newer. Run these commands in an empty folder to create `countries.xlsx` from the bundled sample.

```sh
npm install json-to-excel-kit
npx json-to-excel-kit node_modules/json-to-excel-kit/sample.json countries.xlsx
```

Expand each order's items into rows or export the latest ten open issues from a public GitHub repository.

```sh
npx json-to-excel-kit orders.jsonl orders.xlsx --arrays rows
npx json-to-excel-kit issues pandas-dev/pandas issues.xlsx --limit 10
```

See the [automation guide](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/blob/main/docs/automation.md) for batch exports, the Node.js API and a complete GitHub Actions workflow.

## Try it in your browser

| Tool | What to try |
| --- | --- |
| [JSON to Excel](https://shiva-chunbuk.github.io/JSONTOEXCEL/) | Paste an API response or click **Try two sample files** to combine two months of orders. |
| [JSONL to Excel](https://shiva-chunbuk.github.io/JSONTOEXCEL/jsonl-to-excel/) | Convert one JSON value per line from a `.jsonl` or `.ndjson` file. |
| [Nested JSON](https://shiva-chunbuk.github.io/JSONTOEXCEL/#demo) | Expand four orders into six rows, clean duplicates and download two sheets. |
| [Compare JSON](https://shiva-chunbuk.github.io/JSONTOEXCEL/compare-json/) | [Try the comparison](https://shiva-chunbuk.github.io/JSONTOEXCEL/#compare-demo) to find changes between a CSV and a JSON file using `id`. |
| [Merge](https://shiva-chunbuk.github.io/JSONTOEXCEL/#merge-demo) | Join orders and customers using `customer_id` and `id`. |
| [Excel to JSON](https://shiva-chunbuk.github.io/JSONTOEXCEL/#excel) | Drop an `.xlsx` workbook and select a worksheet. |
| [CSV to JSON](https://shiva-chunbuk.github.io/JSONTOEXCEL/#csv) | Paste CSV or choose a file. Copy the JSON or save it to disk. |
| [GitHub issues to Excel](https://shiva-chunbuk.github.io/JSONTOEXCEL/github-issues-to-excel/) | Choose [Issues](https://shiva-chunbuk.github.io/JSONTOEXCEL/#github) or [Pull requests](https://shiva-chunbuk.github.io/JSONTOEXCEL/#pulls) and click **Try pandas**. |

![Nested orders expanded to rows with a separate customers sheet](https://raw.githubusercontent.com/Shiva-Chunbuk/JSONTOEXCEL/main/docs/nested.png)

## Combine JSON files

Select one or more `.json`, `.jsonl` or `.ndjson` files. JSON Lines needs one complete JSON value per nonblank line. Each array item becomes a row. The converter matches columns by field name, leaves missing values blank and adds a **Source file** column. A file like `{"orders": [...]}` contributes the rows inside the list. An object with several lists or extra metadata stays together as one record. If any file has invalid JSON, the batch stops and identifies that file.

### Single file example

```json
[
  {"id": 101, "customer": {"name": "Aarav", "city": "Mumbai"}, "total": 1290},
  {"id": 102, "customer": {"name": "Maya", "city": "London"}, "total": 850}
]
```

| id | customer.name | customer.city | total |
| ---: | --- | --- | ---: |
| 101 | Aarav | Mumbai | 1290 |
| 102 | Maya | London | 850 |

### How JSON becomes rows

- A top-level array gives one row per item. An object can be exported as a single row.
- For a wrapper like [sample.json](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/blob/main/sample.json), **Rows from** lets you choose the countries list or the whole document. For files with several lists, check **All sheets** to export each nonempty list on its own worksheet. For a batch this creates a sheet per file.
- Nested objects become columns. Lists inside a row stay together as JSON by default. Choose **Numbered columns** to get fields such as `items[0].price`.
- Choose **Separate rows** for one row per list item. The parent fields repeat. Sibling lists align by position, with blanks when one runs out. Empty lists keep the parent row. Deeper lists inside an expanded item remain JSON.
- Missing keys and JSON nulls leave cells blank. Strings beginning with `=` remain literal text. Numbers with more than 15 significant digits are handled as text to preserve IDs.
- The Excel preview shows the first 100 rows and 50 columns. Downloads include the entire selected table. JSON Lines is read in chunks. When served over HTTP, large file imports and workbook exports use a background worker in supported browsers. Data still needs to fit in memory. Each sheet supports up to 1,048,575 data rows plus a header, 16,384 columns and 32,767 characters per cell.

## Choose columns and clean data

Start with **Try nested data**. Under **Rows from**, switch between orders and customers to preview each sheet.

1. In **Columns**, untick unwanted fields, change header names or move fields with the arrows. Enter a template name to reuse that layout. Only the mapping and template name are saved in browser storage.
2. **Clean & profile** shows missing and distinct values, mixed types, duplicate rows and empty rows for the selected columns before cleaning. Trim spaces, drop empty rows or remove duplicates. The sample has six order rows and five after removing duplicates.
3. **Download Excel** exports the selected table or all sheets. Each sheet keeps its own mapping and cleaning choices. Changing the list layout or key separator resets the column selection.

## Repeat with Python

For a single JSON or JSON Lines input, click **Python** to inspect and download `convert.py`. The script includes paths, column names and settings. Run it against a file with the same structure.

```sh
python -m pip install pandas openpyxl
python convert.py orders.json orders.xlsx
```

## Compare and merge files

Choose two JSON, JSONL, CSV or XLSX files. The first nonempty JSON list or worksheet with data is used. Pick the matching key in each file. Numeric `1` matches text `"1"`, while `"001"` stays distinct.

- **Compare** requires nonempty, unique keys. Added, removed and modified records include before and after values. Unchanged rows are counted and left out of the download.
- **Merge** accepts repeated keys. Left keeps all left rows, inner keeps only matches, and full also includes unmatched right rows. Empty keys never match. Repeated keys produce one row per matching pair.

![Compare a CSV and JSON file by customer ID](https://raw.githubusercontent.com/Shiva-Chunbuk/JSONTOEXCEL/main/docs/compare.png)

## Convert Excel or CSV to JSON

The first nonempty row supplies the keys. Blank headers become `Column 1`, `Column 2` and so on. Duplicate keys get a numeric suffix. Blank rows are skipped. The preview shows up to 50 records and 32,000 characters. **Copy** and **Download JSON** include the full selection.

- **Excel** reads one selected sheet from an unencrypted `.xlsx` workbook. Numbers and booleans retain their types. Dates become ISO strings. Formulas use their saved results. Missing cells become `null`. Dotted column names remain literal keys.
- **CSV** accepts UTF-8 text with comma, semicolon, tab or pipe separators. Quoted fields may contain separators and line breaks. Values stay as strings, so an ID like `001` keeps its leading zeros.

![CSV with a quoted name and leading zeros converted to JSON](https://raw.githubusercontent.com/Shiva-Chunbuk/JSONTOEXCEL/main/docs/csv-to-json.png)

## Export GitHub issues and pull requests

1. Choose **GitHub to Excel** and select **Issues** or **Pull requests**. Enter a public repository name such as `pandas-dev/pandas` or paste its GitHub URL.
2. Pick a state and result count, then load the newest matching records. Issues exclude pull requests. Closed pull requests include merged ones, marked `merged` in the export.
3. Click a number to open the record on GitHub. **Download Excel** saves every loaded row with a clickable URL, a frozen header and column filters.

![Public GitHub pull requests with links, titles, states and authors](https://raw.githubusercontent.com/Shiva-Chunbuk/JSONTOEXCEL/main/docs/github-pulls.png)

Both exports include authors, assignees, labels, milestones, descriptions and UTC timestamps. The issues sheet includes comment counts. The pull requests sheet includes draft status, source and target branches and merge time.

[View the issues preview](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/blob/main/docs/github-issues.png)

Only the GitHub tool contacts the [GitHub REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#primary-rate-limit-for-unauthenticated-users). Public requests share a limit of 60 per hour per IP. One page can contain up to 100 items. Issues may need additional pages because GitHub returns them together with pull requests.

## Run from source

[Download the repository](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/archive/refs/heads/main.zip), unzip it and open `index.html` in a modern browser. Keep the scripts, `assets` and `vendor` directories together. File conversions work offline.

From the repository root, use Node.js 22 or newer to run the CLI and tests directly.

```sh
node cli.js sample.json countries.xlsx
node cli.js orders.json report.xlsx --arrays rows --sheets
node --test
```

Running `node 234.js` without arguments reads `sample.json` and replaces `output.xlsx`, as in the original example. The CLI uses the first suggested table. Use the browser to select a different one.

## GitHub Action

Add the [GitHub Marketplace Action](https://github.com/marketplace/actions/github-issues-and-pull-requests-to-excel) to a job to export the latest open issues from a public repository.

```yaml
- uses: Shiva-Chunbuk/JSONTOEXCEL@v1.0.0
  id: report
  with:
    repository: pandas-dev/pandas
    kind: issues
    limit: '10'
```

Use `kind: pulls` for pull requests. The next step can read the workbook path from `steps.report.outputs.file` and the row count from `steps.report.outputs.count`. See the [full workflow](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/blob/main/docs/automation.md#manual-github-action).

## License

[MIT](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/blob/main/LICENSE). Third-party notices for the bundled parsers are in [vendor/LICENSES.txt](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/blob/main/vendor/LICENSES.txt).
