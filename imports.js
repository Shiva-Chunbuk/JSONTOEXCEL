(function () {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const csv = node ? require('./vendor/papaparse.min.js') : Papa;
  const readExcel = node ? require('./vendor/read-excel-file.min.js') : readXlsxFile;

  function readCsv(text) {
    const {data, errors} = csv.parse(text, {
      delimitersToGuess: [',', ';', '\t', '|'], skipEmptyLines: true
    });
    const error = errors.find(e => e.type !== 'Delimiter');
    if (error) throw new Error('Check CSV quotes near row ' + (error.row + 1) + '.');
    return data;
  }

  function records(data) {
    const rows = data.filter(row => row.some(value => value != null && value !== ''));
    if (rows.length < 2) throw new Error('Include a header and at least one data row.');
    const headers = rows[0];
    const used = new Set();
    const keys = Array.from(headers, (value, i) => {
      const base = String(value ?? '').trim() || 'Column ' + (i + 1);
      let key = base, suffix = 2;
      while (used.has(key)) key = base + ' (' + suffix++ + ')';
      used.add(key);
      return key;
    });
    return rows.slice(1).map((row, i) => {
      if (row.length > keys.length) throw new Error('Row ' + (i + 2) + ' has more fields than the header.');
      return Object.fromEntries(keys.map((key, j) => [key, row[j] ?? null]));
    });
  }

  async function sheets(file) {
    const result = await readExcel(file, {trim: false});
    if (!result.length) throw new Error('No worksheets found.');
    return result.map(({sheet, data}) => ({label: sheet, data}));
  }

  const api = {readCsv, records, sheets};
  if (node) module.exports = api;
  else globalThis.Imports = api;
})();
