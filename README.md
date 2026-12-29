# JSON to Excel converter

[Convert JSON](https://shiva-chunbuk.github.io/JSONTOEXCEL/) · [Export GitHub issues](https://shiva-chunbuk.github.io/JSONTOEXCEL/#github)

Drop a JSON file, paste an API response or import public GitHub issues. Preview
the table and download a formatted Excel workbook. Conversion runs in your
browser. No sign-in or API key is required.

Click **Try sample** to see how nested fields become spreadsheet columns.

![Eight JSON records with customer names and cities in the Excel preview](docs/preview.png)

## Export GitHub issues

1. Open [GitHub issues](https://shiva-chunbuk.github.io/JSONTOEXCEL/#github) and enter a public repository name or URL. **Try pandas** loads 25 open issues from `pandas-dev/pandas`.
2. Choose **Open**, **Closed** or **All states** and how many issues to load. **Load issues** fetches the newest ones first and skips pull requests.
3. Click an issue number to check it on GitHub. **Download Excel** saves every loaded issue, even when the preview shows only the first 100.

![GitHub issues in dark mode with 25 open pandas issues ready to download as an Excel workbook](docs/github-issues.png)

Each row includes the number, title, state, author, assignees, labels, milestone,
comment count, creation, update and closing times (UTC), a clickable URL and
the description. Long descriptions continue in additional columns.

This tab requests public data directly from GitHub. The [GitHub API limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#primary-rate-limit-for-unauthenticated-users)
is 60 unauthenticated requests per hour per IP address. Each page can include
up to 100 issues and pull requests combined. If a large export exceeds the
remaining allowance, select a smaller number or wait for the limit to reset.
File uploads and pasted JSON work offline and never go to GitHub.

## Try it offline

1. [Download the repository](https://github.com/Shiva-Chunbuk/JSONTOEXCEL/archive/refs/heads/main.zip) and unzip it, or clone it.
2. Open `index.html` in a modern browser. Keep the scripts and assets next to it.
3. Click **Try sample** or add your own data. Use **Options** to adjust the column separator, list handling, file name and sheet name.
4. Check the preview and click **Download Excel**. The workbook includes a frozen header and column filters.

## Example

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

## How JSON becomes rows

- A top-level array gives one row per item. An object can be exported as a single row.
- For a wrapper like [sample.json](sample.json), **Rows from** lets you choose the countries list or the whole document. Each export contains one selected table.
- Nested objects become columns. Lists inside a row stay together as JSON by default. Choose **Expand into numbered columns** to get fields such as `items[0].price`.
- Missing keys and JSON nulls leave cells blank. Strings beginning with `=` remain literal text. Numbers with more than 15 significant digits are handled as text to preserve IDs.
- The preview shows the first 100 rows and 50 columns. Downloads include the entire selected table. Large files depend on available device memory and Excel's sheet and cell limits.

## Command line

Requires Node.js 22 or newer. No package installation is needed.

```sh
node 234.js sample.json countries.xlsx
node --test
```

Running `node 234.js` without arguments reads `sample.json` and replaces `output.xlsx`, as in the original example. The CLI uses the first suggested table. Use the browser to select a different one.
