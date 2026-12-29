(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const sample = [
    {id: 101, customer: {name: 'Aarav', city: 'Mumbai'}, total: 1290},
    {id: 102, customer: {name: 'Maya', city: 'London'}, total: 850},
    {id: 103, customer: {name: 'Kenji', city: 'Tokyo'}, total: 2340},
    {id: 104, customer: {name: 'Zara', city: 'Dubai'}, total: 450},
    {id: 105, customer: {name: 'Riya', city: 'Delhi'}, total: 1680},
    {id: 106, customer: {name: 'Felix', city: 'Berlin'}, total: 970},
    {id: 107, customer: {name: 'Ana', city: 'Madrid'}, total: 1120},
    {id: 108, customer: {name: 'Noah', city: 'Sydney'}, total: 750}
  ];
  const defaults = {separator: '.', arrays: 'json', sheetName: 'Data', outName: ''};
  const tools = {
    json: ['Convert JSON', $('intro').textContent],
    jsonl: ['Convert JSONL', 'Drop a JSONL or NDJSON file, or paste one JSON record per line.'],
    compare: ['Compare', 'Find added, removed and modified rows by matching a unique key.'],
    merge: ['Merge', 'Match rows from two files using a common ID, then download Excel.'],
    excel: ['Convert Excel', 'Choose a worksheet and turn its rows into JSON objects.'],
    csv: ['Convert CSV', 'Upload or paste CSV. The first row becomes your JSON keys.'],
    github: ['GitHub issues', 'Export public issues with labels, assignees and links to GitHub.'],
    pulls: ['Pull requests', 'Export public GitHub pull requests with branches, authors and merge dates.']
  };
  const drafts = {};
  let view, tool, draft, options, github, toJson, pair, controller, issueRepo, rawTable, table;
  let pending, toastTimer, version = 0, busy = false;
  const starPrompt = $('starPrompt');
  $('dismissStar').onclick = () => {
    starPrompt.remove();
    $('downloadBtn').focus();
  };
  const editor = $('json');
  const drop = $('drop');
  const picker = $('fileInput');
  const repo = $('repo');
  const githubForm = $('githubForm');
  const sheetPreview = document.querySelector('.table-wrap');
  const art = document.querySelector('.hero img');
  const illustration = art.src;
  const label = () => tool === 'pulls' ? 'pull requests' : 'issues';
  const source = () => draft.sources?.[draft.selected];
  const sheets = () => draft.sources?.filter(s => s.path && (draft.file?.batch || s.data.length)) || [];
  const multi = (count = sheets().length) => !!(draft.multi && count > 1 && source()?.path);
  const extension = () => toJson ? '.json' : '.xlsx';

  function notice(text) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
  }

  function message(id, text = '') {
    $(id).hidden = !text;
    $(id).textContent = text;
  }

  function choose(next, demo = false) {
    if (next === view) return;
    view = next;
    tool = view === 'jsonl' ? 'json' : view;
    pair = tool === 'compare' || tool === 'merge';
    github = tool === 'github' || tool === 'pulls';
    toJson = tool === 'excel' || tool === 'csv';
    draft = drafts[tool] ??= {options: {...defaults, sheetName: github ? (tool === 'pulls' ? 'Pull requests' : 'Issues') : 'Data'}};
    options = draft.options;
    const format = view.toUpperCase();
    const target = toJson ? 'JSON' : 'Excel';
    for (const button of document.querySelectorAll('[data-tool]')) {
      button.setAttribute('aria-pressed', button.dataset.tool === (github ? 'github' : tool));
    }
    [$('sourceTitle').textContent, $('intro').textContent] = tools[view];
    $('to').hidden = pair;
    $('targetTitle').textContent = pair ? 'files' : target;
    $('pair').hidden = !pair;
    $('previewName').textContent = target + ' preview';
    art.src = illustration + (toJson ? '#reverse' : '');
    art.classList.toggle('reverse', toJson);
    $('inputTitle').querySelector('use').setAttribute('href', pair ? '#' + tool : github ? '#githubMark' : tool === 'json' ? '#braces' : '#sheet');
    $('outputTitle').querySelector('use').setAttribute('href', toJson ? '#braces' : '#sheet');
    $('sampleBtn').querySelector('span').textContent = github ? 'Try pandas' : 'Try sample';
    $('jsonOptions').hidden = tool !== 'json';
    $('sheetOptions').hidden = $('sheetName').disabled = toJson;
    $('extension').textContent = extension();
    document.querySelector('.modes').hidden = pair || tool === 'excel';
    githubForm.hidden = !github;
    $('githubTab').hidden = $('pullsTab').hidden = !github;
    $('githubTab').setAttribute('aria-pressed', tool === 'github');
    $('pullsTab').setAttribute('aria-pressed', tool === 'pulls');
    $('uploadTab').hidden = $('pasteTab').hidden = github;
    $('uploadTab').querySelector('span').textContent = tool === 'json' ? 'Upload files' : 'Upload file';
    $('pasteTab').querySelector('span').textContent = 'Paste ' + format;
    $('format').hidden = tool !== 'json';
    editor.setAttribute('aria-label', format + ' text');
    editor.placeholder = 'Paste your ' + format + ' here…';
    editor.value = draft.text || '';
    picker.multiple = tool === 'json';
    picker.accept = tool === 'excel' ? '.xlsx' : tool === 'csv' ? '.csv,text/csv' : '.json,.jsonl,.ndjson,application/json';
    $('dropTitle').textContent = toJson ? 'Drop your ' + (tool === 'excel' ? 'Excel' : 'CSV') + ' file' : 'Drop one or more ' + format + ' files';
    $('dropHint').textContent = tool === 'excel' ? 'Use an .xlsx file with column headers' :
      tool === 'csv' ? 'Comma, semicolon, tab or pipe delimited' : 'JSON, JSONL or NDJSON · Files stay on this device';
    $('sourceRow').querySelector('label').textContent = tool === 'excel' ? 'Worksheet' : 'Rows from';
    method(draft.paste);
    resetPreview();
    if (pair) updatePair();
    else if (draft.sources) showSources(draft.sources, draft.selected);
    else if (draft.text) parseInput();
    if (location.protocol !== 'file:' && !demo) {
      const url = new URL(location.href);
      url.hash = next === 'json' ? '' : next;
      history.replaceState(null, '', url);
    }
  }

  function method(paste = false) {
    draft.paste = paste;
    $('editor').hidden = !paste;
    drop.hidden = github || pair || paste;
    $('pasteTab').setAttribute('aria-pressed', paste);
    $('uploadTab').setAttribute('aria-pressed', !paste);
  }

  function updateDownload() {
    const count = sheets().length, all = multi(count);
    $('downloadBtn').disabled = !table || busy;
    $('tableTools').hidden = !table || toJson || github;
    $('pythonBtn').hidden = tool !== 'json' || !!draft.file?.batch;
    $('listTools').hidden = tool !== 'json' || !draft.sources;
    $('layout').value = options.arrays;
    $('multiLabel').hidden = count < 2;
    $('multiText').textContent = 'All ' + count + ' sheets';
    $('multi').checked = all;
    $('sheetName').disabled = $('sheetOptions').hidden = toJson || all;
    $('downloadBtn').querySelector('span').textContent = busy ? 'Preparing…' : toJson ? 'Download JSON' :
      all ? 'Download Excel · ' + count + ' sheets' : 'Download Excel';
    $('copyBtn').hidden = !toJson || !table;
    $('jump').hidden = !table;
  }

  function describeInput() {
    const size = editor.value.length;
    const file = draft.file;
    const hasInput = pair ? !!(draft.left?.name || draft.right?.name) : Boolean(file || size);
    $('charCount').textContent = size.toLocaleString() + (size === 1 ? ' character' : ' characters');
    $('fileDetails').hidden = !hasInput;
    $('noFile').hidden = hasInput;
    $('fileName').textContent = file?.name || (tool === 'csv' ? 'Pasted CSV' : 'Pasted JSON');
    $('fileSize').textContent = file ? (file.detail || (file.size / 1024).toLocaleString(undefined, {maximumFractionDigits: 1}) + ' KB') : $('charCount').textContent;
    $('browse').querySelector('span').textContent = hasInput ? (file?.batch ? 'Replace files' : 'Replace file') : 'Browse files';
    $('samples').hidden = tool !== 'json' || hasInput;
    $('clearBtn').hidden = github ? !repo.value : !hasInput;
    $('sampleBtn').hidden = !$('clearBtn').hidden;
    $('pasteTab').disabled = Boolean(file && !draft.text);
  }

  function blank(title, body) {
    rawTable = table = null;
    $('result').hidden = true;
    $('empty').hidden = false;
    $('emptyTitle').textContent = title || (toJson ? 'Your JSON will appear here' : 'Your table will appear here');
    $('emptyBody').textContent = body || (pair ? 'Choose two files or try the sample.' : github ? 'Load ' + label() + ' to preview your spreadsheet.' :
      tool === 'excel' ? 'Choose a workbook to get started.' : 'Add ' + tool.toUpperCase() + ' to see a live preview.');
    $('jsonPreview').textContent = '';
    $('dimensions').textContent = $('slice').textContent = '';
    document.querySelector('thead').replaceChildren();
    document.querySelector('tbody').replaceChildren();
    updateDownload();
  }

  function previewSheet({columns, rows}) {
    const maxRows = 100, maxColumns = 50;
    const head = document.querySelector('thead');
    const body = document.querySelector('tbody');
    head.replaceChildren();
    body.replaceChildren();
    function cell(tr, value, header) {
      const el = document.createElement(header ? 'th' : 'td');
      const content = String(value ?? '');
      if (header) el.scope = tr.parentElement === head ? 'col' : 'row';
      el.textContent = content.length > 180 ? content.slice(0, 180) + '…' : content;
      if (content.length > 10) el.title = content.slice(0, 2048);
      tr.append(el);
      return el;
    }
    const titles = columns.slice(0, maxColumns);
    const header = head.insertRow();
    if (!github) cell(header, '#', true);
    titles.forEach(key => cell(header, key, true));
    rows.slice(0, maxRows).forEach((record, index) => {
      const tr = body.insertRow();
      if (!github) cell(tr, index + 1, true);
      titles.forEach((key, i) => {
        const el = cell(tr, record[i], github && i === 0);
        if (tool === 'compare' && key === 'Status') el.className = 'diff-' + record[i];
        if (github && i === 0) {
          const link = document.createElement('a');
          link.href = 'https://github.com/' + issueRepo + (tool === 'pulls' ? '/pull/' : '/issues/') + record[i];
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = '#' + record[i];
          el.replaceChildren(link);
        }
        if (github && key === 'State') {
          const badge = document.createElement('span');
          badge.className = 'state ' + record[i];
          badge.textContent = record[i];
          el.replaceChildren(badge);
        }
      });
    });
    const count = (n, unit) => n.toLocaleString() + ' ' + unit + (n === 1 ? '' : 's');
    $('dimensions').textContent = count(rows.length, github ? label().slice(0, -1) : 'row') + ' · ' + count(columns.length, 'column');
    $('slice').textContent = rows.length > maxRows || columns.length > maxColumns
      ? 'Showing ' + Math.min(maxRows, rows.length) + ' × ' + titles.length : '';
    if (rawTable.stats) {
      const {added, removed, modified, unchanged} = rawTable.stats;
      $('dimensions').textContent = added + ' added · ' + removed + ' removed · ' + modified + ' modified · ' + unchanged + ' unchanged';
    }
    sheetPreview.scrollTo(0, 0);
  }

  function convert(item) {
    if (item.table) return item.table;
    return item.files ? JsonTable.combine(item.files, options) : JsonTable.convert(item.data, options);
  }

  function prepare(item, data) {
    const output = Transform.prepare(data, item.config);
    if (!output.rows.length && data.rows.length) throw new Error('Cleaning would remove all rows.');
    return output;
  }

  function refresh() {
    starPrompt.hidden = true;
    message('exportProblem');
    message('problem');
    const source = draft.sources?.[draft.selected];
    if (!source) return;
    sheetPreview.hidden = toJson;
    $('jsonPreview').hidden = !toJson;
    try {
      if (toJson) {
        table = Imports.records(source.data);
        const preview = JSON.stringify(table.slice(0, 50), null, 2);
        $('jsonPreview').textContent = preview.slice(0, 32000);
        $('jsonPreview').scrollTo(0, 0);
        $('dimensions').textContent = table.length.toLocaleString() + (table.length === 1 ? ' record' : ' records');
        $('slice').textContent = table.length > 50 || preview.length > 32000 ? 'Preview shortened' : '';
      } else {
        rawTable = convert(source);
        table = prepare(source, rawTable);
        previewSheet(table);
      }
      $('empty').hidden = true;
      $('result').hidden = false;
    } catch (error) {
      blank('No data to preview', 'Check your input and export options.');
      message('problem', error.message);
      if (draft.sources.length > 1) {
        $('empty').hidden = true;
        $('result').hidden = false;
        $('dimensions').textContent = 'No rows to export. Try another source.';
        $('slice').textContent = '';
      }
    }
    updateDownload();
  }

  function showSources(sources, selected = 0) {
    draft.sources = sources;
    draft.selected = selected;
    $('dataset').replaceChildren();
    sources.forEach(({label}, i) => $('dataset').add(new Option(label || 'All rows', i)));
    $('dataset').selectedIndex = selected;
    $('sourceRow').hidden = sources.length < 2;
    $('format').disabled = !draft.text;
    refresh();
  }

  function parseText(text) {
    try { return JsonTable.parse(text); }
    catch (error) {
      const first = text.trimStart().split('\n', 1)[0];
      if (!text.includes('\n')) throw error;
      try { JsonTable.parse(first); } catch { throw error; }
      return JsonTable.parseLines(text);
    }
  }

  function parseInput() {
    const raw = editor.value;
    if (!raw.trim()) {
      if (draft.file) message('problem', 'This file is empty. Choose a file with data.');
      return;
    }
    try {
      showSources(tool === 'csv' ? [{data: Imports.readCsv(raw)}] : JsonTable.sources(parseText(raw)));
    } catch (error) {
      const position = error.message.match(/line \d+ column \d+/i);
      message('problem', error instanceof SyntaxError
        ? 'Invalid JSON' + (position ? ' at ' + position[0] : '') + '. Check quotes, commas and brackets.'
        : error.message);
      blank('Check your input', 'Correct the data to see a live preview.');
    }
  }

  function resetPreview() {
    starPrompt.hidden = true;
    clearTimeout(pending);
    controller?.abort();
    controller = null;
    issueRepo = '';
    $('githubNote').textContent = tool === 'pulls' ? 'Closed includes merged pull requests.' : 'Pull requests are excluded.';
    issueButton();
    version++;
    if (github) draft.sources = null;
    $('format').disabled = true;
    message('problem');
    message('exportProblem');
    $('toast').hidden = true;
    describeInput();
    blank();
  }

  function changeText(text, file = null) {
    Object.assign(draft, {file, text, sources: null});
    editor.value = text;
    resetPreview();
    parseInput();
  }

  function updatePair() {
    const state = draft, compare = tool === 'compare';
    const change = () => {
      state.sources = null;
      if (draft !== state) return;
      Pairs.display(state, compare, change);
      resetPreview();
      try {
        const result = Pairs.result(state, compare);
        if (result) showSources([{table: result}]);
      } catch (e) { message('problem', e.message); }
    };
    state.change = change;
    if (state.sources) {
      Pairs.display(state, compare, change);
      showSources(state.sources);
    } else change();
  }

  function issueButton() {
    $('loadIssues').querySelector('span').textContent = controller ? 'Cancel' : (issueRepo ? 'Refresh ' : 'Load ') + label();
    $('loadIssues').querySelector('use').setAttribute('href', controller ? '#close' : '#arrow');
  }

  githubForm.oninput = resetPreview;
  githubForm.onsubmit = async event => {
    event.preventDefault();
    const cancel = Boolean(controller);
    resetPreview();
    if (cancel) return;
    controller = new AbortController();
    const {signal} = controller;
    issueButton();
    try {
      const data = await GitHubIssues.load(repo.value, {
        kind: tool === 'pulls' ? 'pulls' : 'issues',
        state: $('issueState').value, limit: Number($('issueLimit').value), signal,
        onProgress(page, count) {
          blank('Loading ' + label() + '…', count.toLocaleString() + ' found so far · Page ' + page);
        }
      });
      if (signal.aborted) return;
      if (data.remaining !== null) $('githubNote').textContent += ' ' + data.remaining + ' GitHub requests left this hour.';
      if (!data.rows.length) return blank('No matching ' + label(), 'Try another state or repository.');
      issueRepo = data.repo;
      showSources([{data: data.rows}]);
    } catch (error) {
      if (signal.aborted) return;
      blank('Could not load ' + label(), 'No data was exported.');
      message('problem', error instanceof TypeError ? 'Could not reach GitHub. Check your connection and try again.' : error.message);
    } finally {
      if (!signal.aborted) {
        controller = null;
        issueButton();
      }
    }
  };

  $('sampleBtn').onclick = async () => {
    if (pair) return Pairs.sample(draft, tool === 'compare', draft.change);
    if (github) {
      repo.value = 'pandas-dev/pandas';
      $('issueState').value = 'open';
      $('issueLimit').value = '25';
      githubForm.requestSubmit();
    } else if (tool === 'excel') {
      const request = version;
      const bytes = await XlsxWriter.create({...JsonTable.convert(sample), sheetName: 'Orders'});
      if (request === version) loadFiles([new File([bytes], 'orders.xlsx')]);
    } else {
      method(true);
      if (view === 'jsonl') {
        changeText(sample.slice(0, 3).map(({id, customer, total}) => JSON.stringify({id, city: customer.city, total})).join('\n'));
      } else {
        changeText(tool === 'csv' ? 'id,name,city\n001,"Sharma, Riya",Delhi\n002,Kenji,Tokyo\n003,Maya,London' : JSON.stringify(sample, null, 2));
      }
      editor.focus();
      editor.setSelectionRange(0, 0);
      editor.scrollTop = 0;
    }
  };
  $('nestedSample').onclick = event => {
    event.stopPropagation();
    if (view === 'jsonl') choose('json');
    const data = {
      orders: [
        {id: 101, customer: 'Aarav', items: [{name: 'Notebook', qty: 2}, {name: 'Pen', qty: 3}]},
        {id: 102, customer: ' Maya ', items: [{name: 'Planner', qty: 1}, {name: 'Planner', qty: 1}]},
        {id: 103, customer: 'Kenji', items: [{name: 'Folder', qty: '4'}]},
        {id: 104, customer: 'Zara', items: []}
      ],
      customers: sample.slice(0, 4).map(({id, customer}) => ({id, ...customer}))
    };
    options.arrays = 'rows';
    draft.multi = true;
    method(true);
    changeText(JSON.stringify(data, null, 2));
    editor.scrollTop = 0;
  };
  $('batchSample').onclick = event => {
    event.stopPropagation();
    loadFiles(['January', 'February'].map((month, i) =>
      new File([JSON.stringify(sample.slice(i * 4, i * 4 + 4))], month + '.json')));
  };
  $('clearBtn').onclick = () => {
    Object.assign(options, defaults);
    draft.multi = false;
    if (pair) {
      draft.left = draft.right = null;
      draft.mode = 'left';
      draft.sources = null;
      updatePair();
      return;
    }
    if (github) {
      options.sheetName = tool === 'pulls' ? 'Pull requests' : 'Issues';
      githubForm.reset();
      resetPreview();
      repo.focus();
    } else {
      method(false);
      changeText('');
      $('browse').focus();
    }
  };
  document.querySelectorAll('[data-tool]').forEach(btn => {
    btn.onclick = () => choose(btn.dataset.tool);
  });
  $('githubTab').onclick = () => choose('github');
  $('pullsTab').onclick = () => choose('pulls');
  $('pasteTab').onclick = () => { method(true); editor.focus(); };
  $('uploadTab').onclick = () => method(false);
  $('format').onclick = () => {
    editor.value = draft.text = JSON.stringify(parseText(editor.value), null, 2);
    describeInput();
    editor.focus();
    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
  };
  editor.oninput = () => {
    Object.assign(draft, {file: null, text: editor.value, sources: null});
    resetPreview();
    pending = setTimeout(parseInput, 160);
  };
  $('dataset').onchange = event => {
    draft.selected = Number(event.target.value);
    if (!source().path) draft.multi = false;
    refresh();
  };
  $('jump').onclick = () => $('outputPanel').scrollIntoView({block: 'center'});

  async function loadFiles(files) {
    if (!files.length) return;
    files = Array.from(files);
    const first = files[0];
    const type = first.name.split('.').pop().toLowerCase();
    if (pair) {
      const side = !draft.left?.table || files.length > 1 ? 'left' : 'right';
      Pairs.load(draft, side, first, draft.change);
      if (files.length > 1) Pairs.load(draft, 'right', files[1], draft.change);
      return;
    }
    if (!['json', 'jsonl', 'ndjson', 'csv', 'xlsx'].includes(type)) return notice('Choose JSON, JSONL, CSV or XLSX.');
    if (files.length > 1 && files.some(f => !/\.(json|jsonl|ndjson)$/i.test(f.name))) return notice('For a batch, choose only JSON files.');
    choose(({xlsx: 'excel', ndjson: 'jsonl'})[type] || type);
    method(false);
    changeText('');
    const request = version;
    blank('Reading files…', 'Preparing the preview on your device.');
    try {
      if (files.length > 1) {
        const entries = [];
        for (const file of files) {
          try {
            const parsed = await LocalFiles.read(file);
            if (request !== version) return;
            entries.push({name: file.name, data: JsonTable.unwrap(parsed)});
          } catch (e) {
            throw new Error('Check the JSON in ' + file.name + '. ' + e.message);
          }
        }
        draft.file = {batch: true, name: files.length + ' JSON files', detail: files.map(f => f.name).join(' · ')};
        showSources([{files: entries, label: 'Combined files'}, ...entries.map(({name, data}) =>
          ({label: name, path: [name.replace(/\.[^.]+$/, '')], data}))]);
      } else if (type === 'xlsx') {
        const sheets = await Imports.sheets(first);
        if (request !== version) return;
        draft.file = first;
        showSources(sheets, Math.max(0, sheets.findIndex(s => s.data.length > 1)));
      } else if (type === 'jsonl' || type === 'ndjson' || (type === 'json' && first.size >= 2097152)) {
        const data = await LocalFiles.read(first, percent => {
          if (request === version) $('emptyTitle').textContent = 'Reading file… ' + percent + '%';
        });
        if (request !== version) return;
        draft.file = first;
        showSources(JsonTable.sources(data));
      } else {
        const text = await first.text();
        if (request === version) changeText(text, first);
        return;
      }
      describeInput();
    } catch (error) {
      if (request !== version) return;
      blank();
      message('problem', type === 'xlsx' ? 'Cannot read this workbook. Choose an unencrypted .xlsx file.' : error.message);
    }
  }
  drop.onclick = () => picker.click();
  picker.onchange = () => {
    loadFiles(Array.from(picker.files));
    picker.value = '';
  };
  for (const eventName of ['dragover', 'drop']) {
    window.addEventListener(eventName, event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      drop.classList.toggle('dragging', eventName === 'dragover');
      if (eventName === 'drop') loadFiles(event.dataTransfer.files);
    });
  }
  window.addEventListener('dragleave', event => {
    if (!event.relatedTarget) drop.classList.remove('dragging');
  });

  function defaultName() {
    if (github) {
      const suffix = tool === 'pulls' ? 'pulls' : 'issues';
      return (issueRepo ? issueRepo.replace('/', '-') + '-' + $('issueState').value : 'github') + '-' + suffix;
    }
    if (pair) return tool === 'compare' ? 'changes' : 'merged';
    if (draft.file?.batch) return 'combined';
    return draft.file?.name.replace(/\.(json|jsonl|ndjson|csv|xlsx)$/i, '') || 'data';
  }
  $('settingsBtn').onclick = () => {
    message('nameError');
    for (const [id, value] of Object.entries(options)) $(id).value = value;
    $('outName').value = options.outName || defaultName();
    $('options').showModal();
  };
  $('optionsForm').onsubmit = event => {
    event.preventDefault();
    const name = $('outName').value.trim().replace(/\.(xlsx|json)$/i, '').trim();
    const sheet = $('sheetName').value.trim();
    if (!name || /[\\/:*?"<>|\x00-\x1f]/.test(name)) return message('nameError', 'Enter a file name without special path characters.');
    if (!sheet || /[\\/?*:[\]\x00-\x1f]|^'|'$|^history$/i.test(sheet)) return message('nameError', 'Use a valid sheet name without / \\ ? * : [ ] or surrounding apostrophes.');
    Object.assign(options, {outName: name === defaultName() ? '' : name, sheetName: sheet});
    setLayout($('arrays').value, $('separator').value);
    $('options').close();
    if (draft.sources) refresh();
    else notice('Options updated for your next export.');
  };
  function setLayout(arrays, separator) {
    if (options.arrays === arrays && options.separator === separator) return;
    Object.assign(options, {arrays, separator});
    for (const item of draft.sources || []) {
      if (item.config?.mapping) {
        delete item.config.mapping;
        notice('List layout changed. Column selection reset.');
      }
    }
  }

  $('layout').replaceChildren(...Array.from($('arrays').options, item => item.cloneNode(true)));
  $('layout').onchange = () => { setLayout($('layout').value, options.separator); refresh(); };
  $('multi').onchange = () => {
    draft.multi = $('multi').checked;
    if (draft.multi && !source().path) {
      draft.selected = draft.sources.indexOf(sheets()[0]);
      $('dataset').selectedIndex = draft.selected;
      refresh();
    } else updateDownload();
  };

  function editTable(edit) {
    const item = source();
    edit(rawTable, item.config || {}, config => {
      table = prepare({config}, rawTable);
      item.config = config;
      previewSheet(table);
      message('exportProblem');
    });
  }
  $('columnsBtn').onclick = () => editTable(TableEdit.columns);
  $('cleanBtn').onclick = () => editTable(TableEdit.clean);

  function exportPlan() {
    if (!multi()) return [{item: source(), sheetName: options.sheetName}];
    return sheets().map(item => ({item, sheetName: item.path.join('.')}));
  }
  $('pythonBtn').onclick = () => {
    const settings = exportPlan().map(({item, sheetName}) => ({path: item.path, config: item.config, sheetName}));
    $('pythonCode').textContent = PandasScript.generate({...options, sheets: settings});
    $('pythonDialog').showModal();
  };
  $('savePython').onclick = () => {
    save($('pythonCode').textContent, 'convert.py', 'text/x-python');
    $('pythonDialog').close();
  };

  $('how').onclick = () => $('guide').showModal();
  document.querySelectorAll('.dismiss').forEach(button => {
    button.onclick = () => button.closest('dialog').close();
  });

  $('copyBtn').onclick = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(table, null, 2));
      notice('JSON copied');
    } catch {
      notice('Clipboard unavailable. Download the JSON instead.');
    }
  };

  function save(data, name, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([data], {type}));
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    if (!starPrompt.isConnected) return notice('Download ready · ' + name);
    $('readyFile').textContent = 'Ready · ' + name;
    starPrompt.hidden = false;
  }

  $('downloadBtn').onclick = async () => {
    if (!table || busy) return;
    const snapshot = table;
    busy = true;
    message('exportProblem');
    updateDownload();
    try {
      const data = toJson ? JSON.stringify(snapshot, null, 2)
        : await LocalFiles.xlsx({sheets: exportPlan().map(({item, sheetName}) => ({
            ...(item === source() ? snapshot : prepare(item, convert(item))), sheetName, issueLinks: github
          }))});
      if (snapshot !== table) return;
      const type = toJson ? 'application/json' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      save(data, (options.outName || defaultName()) + extension(), type);
    } catch (error) {
      if (snapshot === table) {
        starPrompt.hidden = true;
        message('exportProblem', error.message || 'Could not create the download.');
      }
    } finally {
      busy = false;
      updateDownload();
    }
  };

  function followLink() {
    const name = location.hash.slice(1);
    const demos = {demo: 'json', 'jsonl-demo': 'jsonl', 'compare-demo': 'compare', 'merge-demo': 'merge'};
    if (Object.hasOwn(demos, name)) {
      choose(demos[name], true);
      if (!$('sampleBtn').hidden) $(name === 'demo' ? 'nestedSample' : 'sampleBtn').click();
    } else choose(Object.hasOwn(tools, name) ? name : 'json');
  }
  window.addEventListener('hashchange', followLink);
  followLink();
})();
