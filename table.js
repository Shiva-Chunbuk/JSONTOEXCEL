// Keep the table model independent of the DOM and workbook writer.
(function () {
  'use strict';

  function parse(text) {
    const raw = text.replace(/^\uFEFF/, '');
    // Validate first, so quoting a long number can never make invalid JSON valid.
    const parsed = JSON.parse(raw);
    if (!/\d{15}|\d[eE][-+]?\d|\.\d/.test(raw)) return parsed;
    // Excel stores at most 15 significant digits. Quote long tokens before the
    // final parse, skipping JSON strings (including escaped quotation marks).
    const tokens = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    let changed = false;
    const safe = raw.replace(tokens, token => {
      if (token[0] === '"') return token;
      const digits = token.split(/[eE]/)[0].replace(/[-.]/g, '').replace(/^0+/, '');
      if (digits.length <= 15 && isFinite(Number(token)) && (!digits || Number(token) !== 0)) return token;
      changed = true;
      return '"' + token + '"';
    });
    return changed ? JSON.parse(safe) : parsed;
  }

  function sources(value) {
    const whole = {label: 'Whole document', data: value};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [whole];
    const lists = [];
    function find(obj, path) {
      if (path.length > 100) throw new Error('This document is too deeply nested. Simplify it first.');
      for (const [key, item] of Object.entries(obj)) {
        if (!item || typeof item !== 'object') continue;
        const next = path.concat(key);
        if (Array.isArray(item)) {
          const label = next.map(k => k.replace(/\\/g, '\\\\').replace(/\./g, '\\.')).join('.');
          lists.push({label: (label || '(empty key)') + ' (' + item.length.toLocaleString() + ')', data: item});
        } else find(item, next);
      }
    }
    find(value, []);
    // For a simple wrapper, prefer the records over a single cell of JSON.
    // Preserve metadata by default if the root also has scalar fields.
    const wrapper = Object.values(value).every(v => v && typeof v === 'object');
    return wrapper ? [...lists, whole] : [whole, ...lists];
  }

  function convert(data, {separator = '.', arrays = 'json'} = {}) {
    const records = Array.isArray(data) ? data : [data];
    if (records.length === 0) throw new Error('This list is empty. Add at least one row.');
    if (records.length > 1048575) throw new Error('Excel accepts up to 1,048,575 data rows. Split the list first.');

    const indexes = new Map();
    const names = new Set();
    const columns = [];
    // Use the full path as identity. A literal "a.b" and nested a → b must
    // stay separate even if the chosen separator gives them the same title.
    function column(path, title) {
      const id = JSON.stringify(path);
      if (indexes.has(id)) return indexes.get(id);
      if (columns.length === 16384) throw new Error('Too many columns for Excel. Keep lists in one cell or select a smaller table.');
      const base = title || 'value';
      let name = base, suffix = 2;
      while (names.has(name)) name = base + ' (' + suffix++ + ')';
      names.add(name);
      indexes.set(id, columns.length);
      columns.push(name);
      return columns.length - 1;
    }

    function visit(row, value, path, title) {
      if (path.length > 100) throw new Error('This row is too deeply nested. Simplify it first.');
      if (value !== null && typeof value === 'object') {
        const list = Array.isArray(value);
        const keys = Object.keys(value);
        if (keys.length && (!list || arrays === 'columns')) {
          for (const key of keys) {
            const next = list ? (title || 'value') + '[' + key + ']' : (path.length ? title + separator : '') + key;
            visit(row, value[key], path.concat(list ? Number(key) : key), next);
          }
          return;
        }
        if (!path.length && !list) return;
        value = JSON.stringify(value);
      }
      row[column(path, title)] = value;
    }

    const rows = records.map(record => {
      const row = [];
      visit(row, record, [], '');
      return row;
    });
    if (!columns.length) throw new Error('No fields found. Add a property to at least one row.');
    for (const row of rows) row.length = columns.length;
    return {columns, rows};
  }

  function batchData(text) {
    const data = parse(text);
    if (data && !Array.isArray(data) && typeof data === 'object') {
      const fields = Object.values(data);
      if (fields.length === 1 && Array.isArray(fields[0])) return fields[0];
    }
    return data;
  }

  function combine(files, options) {
    const names = [], records = [];
    for (const {name, data} of files) {
      const items = Array.isArray(data) ? data : [data];
      if (!items.length) throw new Error(name + ' has no rows.');
      for (const item of items) {
        names.push(name);
        records.push(item);
      }
    }
    const table = convert(records, options);
    if (table.columns.length >= 16384) throw new Error('No room for the source file column.');
    let title = 'Source file', suffix = 2;
    while (table.columns.includes(title)) title = 'Source file (' + suffix++ + ')';
    table.columns.unshift(title);
    table.rows.forEach((row, i) => row.unshift(names[i]));
    return table;
  }

  const api = {parse, sources, convert, batchData, combine};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.JsonTable = api;
})();
