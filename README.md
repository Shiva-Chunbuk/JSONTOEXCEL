# JSON to Excel converter

**[Open the converter](https://shiva-chunbuk.github.io/JSONTOEXCEL/)** and click **Try sample** to preview a workbook.

Drop a JSON file or paste an API response, preview the table and download a
formatted Excel workbook. The conversion runs locally in your browser. There
is no sign-in, upload server, analytics or conversion quota.

![A nested customer object becomes customer.name and customer.city columns in the Excel preview](docs/preview.png)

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

## Hosting

This is a static site. To publish a copy with GitHub Pages, select the root of the branch containing `index.html` as the publishing source. There is no build step.

Inter is bundled under the [SIL Open Font License](assets/Inter-LICENSE.txt).
