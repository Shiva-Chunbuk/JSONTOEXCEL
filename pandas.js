(function () {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;

  function generate({separator = '.', arrays = 'json', sheets = [{}]} = {}) {
    if (!sheets.length) throw new Error('Select at least one sheet.');
    const writer = node ? require('./workbook.js') : globalThis.XlsxWriter;
    const names = writer.sheetNames(sheets.map(sheet => sheet.sheetName));
    const settings = sheets.map(({path = [], config = {}}, i) => ({
      name: names[i], path,
      mapping: config.mapping?.map(({from, to}) => [from, to.trim()]),
      trim: !!config.trim, removeEmpty: !!config.removeEmpty, dedupe: !!config.dedupe
    }));
    const options = JSON.stringify({separator, arrays, sheets: settings}, null, 2).replace(/'/g, '\\u0027');

    return `"""Install with python -m pip install pandas openpyxl
Run with python convert.py input.json output.xlsx
"""
import json
import sys
from decimal import Decimal
from pathlib import Path

import pandas as pd

OPTIONS = json.loads(r'''${options}''')


def number(text):
    value = Decimal(text)
    if len(value.as_tuple().digits) > 15 or (value and not 2.2251e-308 <= abs(float(value)) < 1e308):
        return text
    return int(text) if text.lstrip("-").isdigit() else float(text)


def read(source):
    with source.open(encoding="utf-8-sig") as stream:
        if source.suffix.lower() in (".jsonl", ".ndjson"):
            return [json.loads(line, parse_int=number, parse_float=number) for line in stream if line.strip()]
        return json.load(stream, parse_int=number, parse_float=number)


def flatten(data):
    names, used, rows = {}, set(), []
    arrays = OPTIONS["arrays"]

    def visit(value, path=(), title="", expand=arrays == "rows"):
        nonlocal count
        if isinstance(value, list) and expand:
            count = max(count, len(value))
            if index < len(value):
                visit(value[index], path, title, False)
            return
        if isinstance(value, dict) and (value or not path):
            prefix = title + OPTIONS["separator"] if path else ""
            for key, child in value.items():
                visit(child, path + (key,), prefix + key, expand)
            return
        if isinstance(value, list) and value and arrays == "columns":
            for i, child in enumerate(value):
                visit(child, path + (i,), f"{title or 'value'}[{i}]")
            return
        if path not in names:
            if len(names) >= 16384:
                raise ValueError("Too many columns for Excel.")
            base = name = title or "value"
            suffix = 2
            while name in used:
                name = f"{base} ({suffix})"
                suffix += 1
            names[path] = name
            used.add(name)
        if isinstance(value, (dict, list)):
            value = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        row[names[path]] = value

    records = data if isinstance(data, list) else [data]
    for record in records:
        index, count = 0, 1
        while index < count:
            if len(rows) >= 1048575:
                raise ValueError("Too many rows for Excel.")
            row = {}
            visit(record)
            rows.append(row)
            index += 1
    if not names:
        raise ValueError("No fields found in the selected data.")
    return names.values(), rows


def prepare(data, sheet):
    for key in sheet["path"]:
        data = data[key]
    columns, rows = flatten(data)
    mapping = sheet.get("mapping", [(name, name) for name in columns])
    source, headers = zip(*mapping)
    missing = set(source) - set(columns)
    if missing:
        raise ValueError(f"Missing columns in {sheet['name']}: {missing}")
    if any(len(name) > 32767 for name in headers):
        raise ValueError("Column name exceeds Excel's 32,767-character limit.")
    result, seen = [], set()
    for row in rows:
        values = [row.get(name) for name in source]
        if sheet["trim"]:
            values = [v.strip() if isinstance(v, str) else v for v in values]
        if any(isinstance(v, str) and len(v) > 32767 for v in values):
            raise ValueError("Cell exceeds Excel's 32,767-character limit.")
        if sheet["removeEmpty"] and all(v is None or not str(v).strip() for v in values):
            continue
        if sheet["dedupe"]:
            key = tuple((isinstance(v, bool), v) for v in values)
            if key in seen:
                continue
            seen.add(key)
        result.append(values)
    return pd.DataFrame(result, columns=headers, dtype=object)


def convert(source, output):
    if source.resolve() == output.resolve() or output.suffix.lower() != ".xlsx":
        raise ValueError("Choose a separate .xlsx output file.")
    data = read(source)
    frames = {sheet["name"]: prepare(data, sheet) for sheet in OPTIONS["sheets"]}
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        for name, frame in frames.items():
            frame.to_excel(writer, sheet_name=name, index=False, freeze_panes=(1, 0))
            tab = writer.sheets[name]
            tab.auto_filter.ref = tab.dimensions
            for row in tab:
                for cell in row:
                    if cell.data_type in ("f", "e"):
                        cell.data_type = "s"


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python convert.py input.json output.xlsx")
    convert(Path(sys.argv[1]), Path(sys.argv[2]))
`;
  }

  if (node) module.exports = {generate};
  else globalThis.PandasScript = {generate};
})();
