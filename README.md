# JSON to Excel

Convert JSON files to a single Excel workbook, turn spreadsheets into JSON or export issues and pull requests from a public GitHub repository. Files stay in your browser. No account or API key is required.

| Tool | What to try |
| --- | --- |
| [JSON to Excel](https://shiva-chunbuk.github.io/JSONTOEXCEL/) | Paste an API response or click **Try two sample files** to combine two months of orders. |
| [Excel to JSON](https://shiva-chunbuk.github.io/JSONTOEXCEL/#excel) | Drop an `.xlsx` workbook and select a worksheet. |
| [CSV to JSON](https://shiva-chunbuk.github.io/JSONTOEXCEL/#csv) | Paste CSV or choose a file. Copy the JSON or save it to disk. |
| [GitHub to Excel](https://shiva-chunbuk.github.io/JSONTOEXCEL/#github) | Choose [Issues](https://shiva-chunbuk.github.io/JSONTOEXCEL/#github) or [Pull requests](https://shiva-chunbuk.github.io/JSONTOEXCEL/#pulls) and click **Try pandas**. |

![January and February orders combined in one spreadsheet with the source filename on every row](docs/preview.png)

## Combine JSON files

Select multiple `.json` files at once. Each array item becomes a row. The converter matches columns by field name, leaves missing values blank and adds a **Source file** column. A file like `{"orders": [...]}` contributes the rows inside the list. An object with several lists or extra metadata stays together as one record. If any file has invalid JSON, the batch stops and identifies that file.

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
- For a wrapper like [sample.json](sample.json), **Rows from** lets you choose the countries list or the whole document. Each export contains one selected table.
- Nested objects become columns. Lists inside a row stay together as JSON by default. Choose **Expand into numbered columns** to get fields such as `items[0].price`.
- Missing keys and JSON nulls leave cells blank. Strings beginning with `=` remain literal text. Numbers with more than 15 significant digits are handled as text to preserve IDs.
- The Excel preview shows the first 100 rows and 50 columns. Downloads include the entire selected table. Large files depend on available device memory and Excel's sheet and cell limits.

## Convert Excel or CSV to JSON

The first nonempty row supplies the keys. Blank headers become `Column 1`, `Column 2` and so on. Duplicate keys get a numeric suffix. Blank rows are skipped. The preview shows up to 50 records and 32,000 characters. **Copy** and **Download JSON** include the full selection.

- **Excel** reads one selected sheet from an unencrypted `.xlsx` workbook. Numbers and booleans retain their types. Dates become ISO strings. Formulas use their saved results. Missing cells become `null`. Dotted column names remain literal keys.
- **CSV** accepts UTF-8 text with comma, semicolon, tab or pipe separators. Quoted fields may contain separators and line breaks. Values stay as strings, so an ID like `001` keeps its leading zeros.

![CSV with a quoted name and leading zeros converted to JSON](docs/csv-to-json.png)

## Export GitHub issues and pull requests

1. Choose **GitHub to Excel** and select **Issues** or **Pull requests**. Enter a public repository name such as `pandas-dev/pandas` or paste its GitHub URL.
2. Pick a state and result count, then load the newest matching records. Issues exclude pull requests. Closed pull requests include merged ones, marked `merged` in the export.
3. Click a number to open the record on GitHub. **Download Excel** saves every loaded row with a clickable URL, a frozen header and column filters.

![Public GitHub pull requests with links, titles, states and authors](docs/github-pulls.png)

Both exports include authors, assignees, labels, milestones, descriptions and UTC timestamps. The issues sheet includes comment counts. The pull requests sheet includes draft status, source and target branches and merge time.

[View the issues preview](docs/github-issues.png)

Only the GitHub tool contacts the [GitHub REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#primary-rate-limit-for-unauthenticated-users). Public requests share a limit of 60 per hour per IP. One page can contain up to 100 items. Issues may need additional pages because GitHub returns them together with pull requests.

## Run locally

[Download the repository](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/archive/refs/heads/main.zip), unzip it and open `index.html` in a modern browser. Keep the scripts, `assets` and `vendor` directories together. File conversions work offline.

## Command line

Requires Node.js 22 or newer. No package installation is needed.

```sh
node 234.js sample.json countries.xlsx
node --test
```

Running `node 234.js` without arguments reads `sample.json` and replaces `output.xlsx`, as in the original example. The CLI uses the first suggested table. Use the browser to select a different one.

## License

[MIT](LICENSE). Third-party notices for the bundled parsers are in [vendor/LICENSES.txt](vendor/LICENSES.txt).
