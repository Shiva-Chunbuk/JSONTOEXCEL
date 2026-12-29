(function () {
  'use strict';

  const missing = value => value == null || (typeof value === 'string' && !value.trim());
  const scalar = value => value instanceof Date ? [value.getTime()] : value;
  const key = value => missing(value) ? null : value instanceof Date ? value.toISOString() : String(value);
  const indexes = columns => new Map(columns.map((name, i) => [name, i]));

  function columnIndex(table, name) {
    const i = table.columns.indexOf(name);
    if (i < 0) throw new Error('Unknown column: ' + name);
    return i;
  }

  function checkSize(width, height = 0) {
    if (width > 16384) throw new Error('Excel supports up to 16,384 columns.');
    if (height > 1048575) throw new Error('Excel supports up to 1,048,575 data rows.');
  }

  function duplicateCheck(columns) {
    const seen = new Set();
    return row => {
      const id = JSON.stringify(columns.map((_, i) => scalar(row[i])));
      if (seen.has(id)) return true;
      seen.add(id);
      return false;
    };
  }

  function prepare(table, {mapping, trim, removeEmpty, dedupe} = {}) {
    let {columns, rows} = table;
    if (mapping !== undefined) {
      if (!Array.isArray(mapping) || !mapping.length) throw new Error('Select at least one column.');
      const source = indexes(columns);
      const order = mapping.map(item => {
        if (missing(item?.from) || !source.has(item.from)) throw new Error('Unknown column: ' + item?.from);
        return source.get(item.from);
      });
      columns = mapping.map(({to}) => typeof to === 'string' ? to.trim() : '');
      if (columns.includes('')) throw new Error('Column names cannot be blank.');
      if (new Set(order).size !== order.length || new Set(columns).size !== columns.length) {
        throw new Error('Duplicate columns in mapping. Use each column and name once.');
      }
      rows = rows.map(row => order.map(i => row[i]));
    }
    if (trim) rows = rows.map(row => row.map(value => typeof value === 'string' ? value.trim() : value));
    if (removeEmpty) rows = rows.filter(row => !row.every(missing));
    if (dedupe) {
      const duplicate = duplicateCheck(columns);
      rows = rows.filter(row => !duplicate(row));
    }
    return {columns, rows};
  }

  function profile({columns, rows}) {
    let duplicates = 0, empty = 0;
    const duplicate = duplicateCheck(columns);
    for (const row of rows) {
      if (duplicate(row)) duplicates++;
      if (row.every(missing)) empty++;
    }
    const fields = columns.map((name, i) => {
      let blanks = 0;
      const values = new Set(), types = new Set();
      for (const row of rows) {
        const value = row[i];
        if (missing(value)) blanks++;
        else {
          values.add(JSON.stringify(scalar(value)));
          types.add(value instanceof Date ? 'date' : typeof value);
        }
      }
      return {name, missing: blanks, unique: values.size, types: [...types]};
    });
    return {duplicates, empty, columns: fields};
  }

  function uniqueNames(names) {
    const used = new Set();
    return names.map(base => {
      let name = base, i = 2;
      while (used.has(name)) name = base + ' (' + i++ + ')';
      used.add(name);
      return name;
    });
  }

  function byKey(table, i) {
    const entries = new Map();
    for (const row of table.rows) {
      const id = key(row[i]);
      if (id === null) throw new Error('Empty key in ' + table.columns[i] + '. Select a complete column.');
      if (entries.has(id)) throw new Error('Duplicate key in ' + table.columns[i] + '. Select a unique column.');
      entries.set(id, row);
    }
    return entries;
  }

  function compare(left, right, leftKey, rightKey = leftKey) {
    const a = columnIndex(left, leftKey), b = columnIndex(right, rightKey);
    const from = indexes(left.columns), to = indexes(right.columns);
    from.delete(leftKey);
    to.delete(rightKey);
    const fields = [...new Set([...from.keys(), ...to.keys()])];
    checkSize(3 + 2 * fields.length);
    const before = byKey(left, a), after = byKey(right, b);
    const title = ['Status', 'Changed fields'].includes(leftKey) ? leftKey + ' (key)' : leftKey;
    const columns = uniqueNames(['Status', title, 'Changed fields',
      ...fields.flatMap(name => ['Before ' + name, 'After ' + name])]);
    const rows = [], stats = {added: 0, removed: 0, modified: 0, unchanged: 0};
    function add(oldRow, newRow) {
      const status = !oldRow ? 'Added' : !newRow ? 'Removed' : 'Modified';
      const changed = status === 'Modified'
        ? fields.filter(name => key(oldRow[from.get(name)]) !== key(newRow[to.get(name)])) : [];
      if (status === 'Modified' && !changed.length) {
        stats.unchanged++;
        return;
      }
      checkSize(columns.length, rows.length + 1);
      const row = [status, oldRow?.[a] ?? newRow[b], changed.join(', ')];
      for (const name of fields) row.push(oldRow?.[from.get(name)] ?? null, newRow?.[to.get(name)] ?? null);
      rows.push(row);
      stats[status.toLowerCase()]++;
    }
    for (const [id, row] of before) add(row, after.get(id));
    for (const [id, row] of after) if (!before.has(id)) add(null, row);
    return {columns, rows, stats};
  }

  function merge(left, right, leftKey, rightKey = leftKey, mode = 'left') {
    if (!['left', 'inner', 'full'].includes(mode)) throw new Error('Choose left, inner or full join.');
    const a = columnIndex(left, leftKey), b = columnIndex(right, rightKey);
    checkSize(left.columns.length + right.columns.length - 1);
    const names = new Set(left.columns);
    const extra = right.columns.filter(name => name !== rightKey);
    const columns = uniqueNames(left.columns.concat(extra.map(name => names.has(name) ? name + ' (right)' : name)));
    const groups = new Map(), matched = new Set();
    for (const row of right.rows) {
      const id = key(row[b]);
      if (id === null) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    // Count the result first so a many-to-many join cannot overflow Excel mid-export.
    let count = 0;
    for (const row of left.rows) {
      const id = key(row[a]), matches = groups.get(id);
      if (mode === 'full' && matches) matched.add(id);
      count += matches ? matches.length : Number(mode !== 'inner');
    }
    const remaining = mode === 'full' ? right.rows.filter(row => !matched.has(key(row[b]))) : [];
    checkSize(columns.length, count + remaining.length);
    const rows = [];
    function add(leftRow, rightRow) {
      const row = left.columns.map((_, i) => leftRow?.[i] ?? null);
      if (!leftRow) row[a] = rightRow[b] ?? null;
      right.columns.forEach((_, i) => { if (i !== b) row.push(rightRow?.[i] ?? null); });
      rows.push(row);
    }
    for (const row of left.rows) {
      const matches = groups.get(key(row[a]));
      if (matches) for (const other of matches) add(row, other);
      else if (mode !== 'inner') add(row, null);
    }
    for (const row of remaining) add(null, row);
    return {columns, rows};
  }

  const api = {prepare, profile, compare, merge};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.Transform = api;
})();
