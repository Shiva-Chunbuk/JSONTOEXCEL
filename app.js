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
    excel: ['Convert Excel', 'Choose a worksheet and turn its rows into JSON objects.'],
    csv: ['Convert CSV', 'Upload or paste CSV. The first row becomes your JSON keys.'],
    github: ['GitHub issues', 'Export public issues with labels, assignees and links to GitHub.'],
    pulls: ['Pull requests', 'Export public GitHub pull requests with branches, authors and merge dates.']
  };
  const drafts = {};
  let tool, draft, options, github, toJson, controller, issueRepo, table;
  let pending, toastTimer, version = 0, busy = false;
  const editor = $('json');
  const drop = $('drop');
  const picker = $('fileInput');
  const repo = $('repo');
  const githubForm = $('githubForm');
  const sheetPreview = document.querySelector('.table-wrap');
  const art = document.querySelector('.hero img');
  const illustration = art.src;
  const label = () => tool === 'pulls' ? 'pull requests' : 'issues';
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

  function choose(next) {
    if (next === tool) return;
    tool = next;
    github = tool === 'github' || tool === 'pulls';
    toJson = tool === 'excel' || tool === 'csv';
    draft = drafts[tool] ??= {options: {...defaults, sheetName: github ? (tool === 'pulls' ? 'Pull requests' : 'Issues') : 'Data'}};
    options = draft.options;
    const format = tool === 'csv' ? 'CSV' : 'JSON';
    const target = toJson ? 'JSON' : 'Excel';
    for (const button of document.querySelectorAll('[data-tool]')) {
      button.setAttribute('aria-pressed', button.dataset.tool === (github ? 'github' : tool));
    }
    [$('sourceTitle').textContent, $('intro').textContent] = tools[tool];
    $('targetTitle').textContent = target;
    $('previewName').textContent = target + ' preview';
    art.src = illustration + (toJson ? '#reverse' : '');
    art.classList.toggle('reverse', toJson);
    $('inputTitle').querySelector('use').setAttribute('href', github ? '#githubMark' : tool === 'json' ? '#braces' : '#sheet');
    $('outputTitle').querySelector('use').setAttribute('href', toJson ? '#braces' : '#sheet');
    $('sampleBtn').querySelector('span').textContent = github ? 'Try pandas' : 'Try sample';
    $('jsonOptions').hidden = tool !== 'json';
    $('sheetOptions').hidden = $('sheetName').disabled = toJson;
    $('extension').textContent = extension();
    document.querySelector('.modes').hidden = tool === 'excel';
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
    picker.accept = tool === 'excel' ? '.xlsx' : tool === 'csv' ? '.csv,text/csv' : '.json,application/json';
    $('dropTitle').textContent = toJson ? 'Drop your ' + (tool === 'excel' ? 'Excel' : 'CSV') + ' file' : 'Drop one or more JSON files';
    $('dropHint').textContent = tool === 'excel' ? 'Use an .xlsx file with column headers' :
      tool === 'csv' ? 'Comma, semicolon, tab or pipe delimited' : 'Each file adds rows to the same sheet';
    $('sourceRow').querySelector('label').textContent = tool === 'excel' ? 'Worksheet' : 'Rows from';
    method(draft.paste);
    resetPreview();
    if (draft.sources) showSources(draft.sources, draft.selected);
    else if (draft.text) parseInput();
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.hash = tool === 'json' ? '' : tool;
      history.replaceState(null, '', url);
    }
  }

  function method(paste = false) {
    draft.paste = paste;
    $('editor').hidden = !paste;
    drop.hidden = github || paste;
    $('pasteTab').setAttribute('aria-pressed', paste);
    $('uploadTab').setAttribute('aria-pressed', !paste);
  }

  function updateDownload() {
    $('downloadBtn').disabled = !table || busy;
    $('downloadBtn').querySelector('span').textContent = busy ? 'Preparing…' : toJson ? 'Download JSON' : 'Download Excel';
    $('copyBtn').hidden = !toJson || !table;
    $('jump').hidden = !table;
  }

  function describeInput() {
    const size = editor.value.length;
    const file = draft.file;
    const hasInput = Boolean(file || size);
    $('charCount').textContent = size.toLocaleString() + (size === 1 ? ' character' : ' characters');
    $('fileDetails').hidden = !hasInput;
    $('noFile').hidden = hasInput;
    $('fileName').textContent = file?.name || (tool === 'csv' ? 'Pasted CSV' : 'Pasted JSON');
    $('fileSize').textContent = file ? (file.detail || (file.size / 1024).toLocaleString(undefined, {maximumFractionDigits: 1}) + ' KB') : $('charCount').textContent;
    $('browse').querySelector('span').textContent = hasInput ? (file?.batch ? 'Replace files' : 'Replace file') : 'Browse files';
    $('batchSample').hidden = tool !== 'json' || hasInput;
    $('clearBtn').hidden = github ? !repo.value : !hasInput;
    $('sampleBtn').hidden = !$('clearBtn').hidden;
    $('pasteTab').disabled = Boolean(file?.batch);
  }

  function blank(title, body) {
    table = null;
    $('result').hidden = true;
    $('empty').hidden = false;
    $('emptyTitle').textContent = title || (toJson ? 'Your JSON will appear here' : 'Your table will appear here');
    $('emptyBody').textContent = body || (github ? 'Load ' + label() + ' to preview your spreadsheet.' :
      tool === 'excel' ? 'Choose a workbook to get started.' : 'Add ' + tool.toUpperCase() + ' to see a live preview.');
    $('jsonPreview').textContent = '';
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
    sheetPreview.scrollTo(0, 0);
  }

  function refresh() {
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
        table = source.files ? JsonTable.combine(source.files, options) : JsonTable.convert(source.data, options);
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

  function parseInput() {
    const raw = editor.value;
    if (!raw.trim()) {
      if (draft.file) message('problem', 'This file is empty. Choose a file with data.');
      return;
    }
    try {
      showSources(tool === 'csv' ? [{data: Imports.readCsv(raw)}] : JsonTable.sources(JsonTable.parse(raw)));
    } catch (error) {
      const position = error.message.match(/line \d+ column \d+/i);
      message('problem', error instanceof SyntaxError
        ? 'Invalid JSON' + (position ? ' at ' + position[0] : '') + '. Check quotes, commas and brackets.'
        : error.message);
      blank('Check your input', 'Correct the data to see a live preview.');
    }
  }

  function resetPreview() {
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
      changeText(tool === 'csv' ? 'id,name,city\n001,"Sharma, Riya",Delhi\n002,Kenji,Tokyo\n003,Maya,London' : JSON.stringify(sample, null, 2));
      editor.focus();
      editor.setSelectionRange(0, 0);
      editor.scrollTop = 0;
    }
  };
  $('batchSample').onclick = event => {
    event.stopPropagation();
    loadFiles(['January', 'February'].map((month, i) =>
      new File([JSON.stringify(sample.slice(i * 4, i * 4 + 4))], month + '.json')));
  };
  $('clearBtn').onclick = () => {
    Object.assign(options, defaults);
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
    editor.value = draft.text = JSON.stringify(JsonTable.parse(editor.value), null, 2);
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
    refresh();
  };
  $('jump').onclick = () => $('outputPanel').scrollIntoView({block: 'center'});

  async function loadFiles(files) {
    if (!files.length) return;
    const first = files[0];
    const type = first.name.split('.').pop().toLowerCase();
    if (!['json', 'csv', 'xlsx'].includes(type)) return notice('Choose a .json, .csv or .xlsx file.');
    if (files.length > 1 && files.some(f => !/\.json$/i.test(f.name))) return notice('For a batch, choose only JSON files.');
    choose(type === 'xlsx' ? 'excel' : type);
    method(false);
    changeText('');
    const request = version;
    blank('Reading files…', 'Preparing the preview on your device.');
    try {
      if (files.length > 1) {
        const entries = [];
        for (const file of files) {
          const text = await file.text();
          if (request !== version) return;
          try {
            entries.push({name: file.name, data: JsonTable.batchData(text)});
          } catch {
            throw new Error('Check the JSON in ' + file.name + '. No files were combined.');
          }
        }
        draft.file = {batch: true, name: files.length + ' JSON files', detail: files.map(f => f.name).join(' · ')};
        showSources([{files: entries}]);
      } else if (type === 'xlsx') {
        const sheets = await Imports.sheets(first);
        if (request !== version) return;
        draft.file = first;
        showSources(sheets, Math.max(0, sheets.findIndex(s => s.data.length > 1)));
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
    if (draft.file?.batch) return 'combined';
    return draft.file?.name.replace(/\.(json|csv|xlsx)$/i, '') || 'data';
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
    Object.assign(options, {outName: name === defaultName() ? '' : name, sheetName: sheet, arrays: $('arrays').value, separator: $('separator').value});
    $('options').close();
    if (draft.sources) refresh();
    else notice('Options updated for your next export.');
  };
  $('how').onclick = () => $('guide').showModal();
  document.querySelectorAll('.dismiss').forEach(button => {
    button.onclick = () => button.closest('dialog').close();
  });
  $('theme').onclick = () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('theme').setAttribute('aria-label', 'Switch to ' + (dark ? 'light' : 'dark') + ' mode');
    $('theme').querySelector('use').setAttribute('href', dark ? '#sun' : '#moon');
  };

  $('copyBtn').onclick = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(table, null, 2));
      notice('JSON copied');
    } catch {
      notice('Clipboard unavailable. Download the JSON instead.');
    }
  };

  $('downloadBtn').onclick = async () => {
    if (!table || busy) return;
    const snapshot = table;
    busy = true;
    message('exportProblem');
    updateDownload();
    try {
      const data = toJson ? JSON.stringify(snapshot, null, 2)
        : await XlsxWriter.create({...snapshot, sheetName: options.sheetName, issueLinks: github});
      if (snapshot !== table) return;
      const type = toJson ? 'application/json' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([data], {type}));
      link.download = (options.outName || defaultName()) + extension();
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      notice('Download ready · ' + link.download);
    } catch (error) {
      if (snapshot === table) message('exportProblem', error.message || 'Could not create the download.');
    } finally {
      busy = false;
      updateDownload();
    }
  };

  function followLink() {
    const name = location.hash.slice(1);
    choose(Object.hasOwn(tools, name) ? name : 'json');
  }
  window.addEventListener('hashchange', followLink);
  followLink();
})();
