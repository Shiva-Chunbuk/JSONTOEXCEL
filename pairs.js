const Pairs = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const sides = ['left', 'right'];
  const types = '.json,.jsonl,.ndjson,.csv,.xlsx';

  async function read(file) {
    let data;
    if (/\.xlsx$/i.test(file.name)) {
      const sheets = await Imports.sheets(file);
      data = sheets.find(s => s.data.length > 1)?.data || [];
    } else if (/\.csv$/i.test(file.name)) data = Imports.readCsv(await file.text());
    else {
      const sources = JsonTable.sources(await LocalFiles.read(file));
      return JsonTable.convert((sources.find(s => s.path && s.data.length) || sources[0]).data);
    }
    const records = Imports.records(data);
    const columns = Object.keys(records[0]);
    return {columns, rows: records.map(item => columns.map(name => {
      const value = item[name];
      return value instanceof Date ? value.toISOString() : value;
    }))};
  }

  function display(state, compare, change) {
    $('joinField').hidden = compare;
    $('joinMode').value = state.mode || 'left';
    $('joinMode').onchange = () => { state.mode = $('joinMode').value; change(); };
    $('pairHint').textContent = (compare ? 'Choose a unique key in each file. ' : 'Repeated keys produce one row per match. ') +
      'JSON, JSONL, CSV or XLSX · Uses the first list or data sheet.';
    $('pairFiles').replaceChildren();
    for (const side of sides) {
      const item = state[side] ??= {};
      const title = compare ? (side === 'left' ? 'Before' : 'After') : (side === 'left' ? 'Left' : 'Right');
      const field = document.createElement('div');
      field.className = 'pair-field';
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = types;
      input.hidden = true;
      input.id = side + 'File';
      const button = document.createElement('button');
      button.textContent = item.name || 'Choose file';
      button.title = button.textContent;
      button.onclick = () => input.click();
      input.onchange = () => { if (input.files.length) load(state, side, input.files[0], change); };
      const key = document.createElement('select');
      key.setAttribute('aria-label', title + ' key');
      key.disabled = !item.table;
      if (item.table) {
        for (const name of item.table.columns) key.add(new Option(name, name));
        key.value = item.key;
      } else key.add(new Option('Select key'));
      key.onchange = () => { item.key = key.value; change(); };
      const heading = document.createElement('strong');
      heading.textContent = title + (item.table ? ' · ' + item.table.rows.length.toLocaleString() + ' rows' : '');
      field.append(heading, input, button, key);
      $('pairFiles').append(field);
    }
  }

  async function load(state, side, file, change) {
    const item = state[side] = {name: 'Reading…'};
    change();
    try {
      item.table = await read(file);
      item.key = item.table.columns.find(name => /^id$/i.test(name)) || item.table.columns[0];
      item.name = file.name;
    } catch (e) {
      item.error = file.name + ' · ' + e.message;
      item.name = 'Replace file';
    }
    if (item === state[side]) change();
  }

  function sample(state, compare, change) {
    const files = compare ? [
      ['before.csv', 'id,plan,name\n101,Free,Aarav\n102,Pro,Maya\n103,Pro,Kenji'],
      ['after.json', '[{"id":101,"plan":"Pro","name":"Aarav"},{"id":103,"plan":"Pro","name":"Kenji"},{"id":104,"plan":"Free","name":"Zara"}]']
    ] : [
      ['orders.csv', 'customer_id,order,total\n101,A1,1250\n102,A2,900\n101,A3,250\n103,A4,650'],
      ['customers.json', '[{"id":101,"name":"Aarav","city":"Mumbai"},{"id":102,"name":"Maya","city":"London"},{"id":104,"name":"Zara","city":"Dubai"}]']
    ];
    files.forEach(([name, text], i) => load(state, sides[i], new File([text], name), change));
  }

  function result({left, right, mode}, compare) {
    if (left.error || right.error) throw new Error(left.error || right.error);
    if (!left.table || !right.table) return null;
    const args = [left.table, right.table, left.key, right.key];
    return compare ? Transform.compare(...args) : Transform.merge(...args, mode);
  }

  return {display, load, sample, result};
})();
