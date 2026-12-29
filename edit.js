const TableEdit = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const storageKey = 'json-to-excel:columns';
  const mapping = $('mapping');
  const templates = $('templates');
  const submit = $('columnsForm').querySelector('[type=submit]');

  function render(columns, selected = columns.map(from => ({from, to: from}))) {
    mapping.replaceChildren();
    const chosen = new Set(selected.map(item => item.from));
    const rest = columns.filter(name => !chosen.has(name)).map(from => ({from, to: from}));
    for (const {from, to} of selected.concat(rest)) {
      const row = document.createElement('div');
      row.className = 'map-row';
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = chosen.has(from);
      label.append(check, from);
      label.title = from;
      const name = document.createElement('input');
      name.value = to;
      name.setAttribute('aria-label', 'Rename ' + from);
      check.onchange = () => { name.disabled = !check.checked; };
      check.onchange();
      row.append(label, name);
      for (const up of [true, false]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = up ? '↑' : '↓';
        button.setAttribute('aria-label', 'Move ' + from + (up ? ' up' : ' down'));
        button.onclick = () => {
          if (up) row.previousElementSibling?.before(row);
          else row.nextElementSibling?.after(row);
          button.focus();
        };
        row.append(button);
      }
      mapping.append(row);
    }
  }

  function columns(raw, config, apply) {
    const error = $('mappingError');
    error.hidden = true;
    $('templateName').value = '';
    let saved = new Map();
    try { saved = new Map(JSON.parse(localStorage.getItem(storageKey))); } catch {}
    function persist() {
      try { localStorage.setItem(storageKey, JSON.stringify([...saved])); }
      catch { throw new Error('Browser storage is unavailable. Apply without a template name.'); }
    }
    function list() {
      templates.replaceChildren(new Option('Current columns', ''));
      for (const name of saved.keys()) templates.add(new Option(name, name));
      $('deleteTemplate').disabled = true;
      submit.disabled = false;
    }
    list();
    render(raw.columns, config.mapping);
    templates.onchange = () => {
      $('deleteTemplate').disabled = !templates.value;
      const layout = saved.get(templates.value);
      const absent = layout?.find(item => !raw.columns.includes(item.from));
      error.hidden = !absent;
      submit.disabled = !!absent;
      if (absent) error.textContent = 'This template requires column “' + absent.from + '”.';
      render(raw.columns, absent ? config.mapping : layout ?? config.mapping);
    };
    $('deleteTemplate').onclick = () => {
      saved.delete(templates.value);
      try { persist(); list(); templates.onchange(); }
      catch (e) { error.hidden = false; error.textContent = e.message; }
    };
    $('resetMapping').onclick = () => {
      list();
      render(raw.columns);
      $('templateName').value = '';
      error.hidden = true;
    };
    $('columnsForm').onsubmit = event => {
      event.preventDefault();
      const layout = Array.from(mapping.children)
        .filter(row => row.querySelector('input').checked)
        .map(row => ({from: row.firstChild.title, to: row.children[1].value.trim()}));
      try {
        Transform.prepare({columns: raw.columns, rows: []}, {mapping: layout});
        const name = $('templateName').value.trim();
        if (name) {
          if (saved.has(name)) throw new Error('That name is in use. Choose another template name.');
          saved.set(name, layout);
          persist();
        }
        apply({...config, mapping: layout});
        $('columnsDialog').close();
      } catch (e) {
        error.hidden = false;
        error.textContent = e.message;
      }
    };
    $('columnsDialog').onclose = () => {
      mapping.replaceChildren();
      templates.onchange = $('deleteTemplate').onclick = $('resetMapping').onclick = $('columnsForm').onsubmit = null;
    };
    $('columnsDialog').showModal();
  }

  function clean(raw, config, apply) {
    const selected = Transform.prepare(raw, {mapping: config.mapping});
    const {duplicates, empty, columns} = Transform.profile(selected);
    $('quality').textContent = 'Before cleaning · ' + selected.rows.length.toLocaleString() +
      ' rows · ' + duplicates + ' duplicate · ' + empty + ' empty';
    $('profile').replaceChildren();
    for (const {name, types, missing, unique} of columns) {
      const row = $('profile').insertRow();
      for (const item of [name, types.join(', ') || '—', missing, unique]) row.insertCell().textContent = item;
      if (types.length > 1) row.cells[1].className = 'mixed';
    }
    const fields = ['trim', 'removeEmpty', 'dedupe'];
    for (const id of fields) $(id).checked = !!config[id];
    $('cleanError').hidden = true;
    $('cleanForm').onsubmit = event => {
      event.preventDefault();
      const next = {...config};
      for (const id of fields) next[id] = $(id).checked;
      try {
        apply(next);
        $('cleanDialog').close();
      } catch (e) {
        $('cleanError').hidden = false;
        $('cleanError').textContent = e.message;
      }
    };
    $('cleanDialog').onclose = () => { $('cleanForm').onsubmit = null; };
    $('cleanDialog').showModal();
  }

  return {columns, clean};
})();
