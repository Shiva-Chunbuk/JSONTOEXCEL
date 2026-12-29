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
  const jsonOptions = {...defaults};
  const issueOptions = {...defaults, sheetName: 'Issues'};
  let options = jsonOptions;
  let github = false, controller, issueRepo = '';
  let sources = [], selected = 0, documentValue, table, file;
  let pending, toastTimer, version = 0, busy = false;
  const editor = $('json');
  const drop = $('drop');
  const picker = $('fileInput');
  const repo = $('repo');
  const githubForm = $('githubForm');
  const intro = $('intro').textContent;
  const githubNote = $('githubNote').textContent;

  function notice(text) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
  }

  function mode(name) {
    for (const choice of ['upload', 'paste', 'github']) {
      $(choice + 'Tab').setAttribute('aria-pressed', choice === name);
    }
    $('editor').hidden = name !== 'paste';
    drop.hidden = name !== 'upload';
    const useGitHub = name === 'github';
    if (github !== useGitHub) {
      github = useGitHub;
      githubForm.hidden = !github;
      options = github ? issueOptions : jsonOptions;
      $('jsonOptions').hidden = github;
      $('sourceTitle').textContent = github ? 'GitHub issues' : 'Convert JSON';
      $('intro').textContent = github ? 'Export public issues with labels, assignees and links back to GitHub.' : intro;
      $('sampleBtn').querySelector('span').textContent = github ? 'Try pandas' : 'Try sample';
      resetPreview();
      if (!github) parseInput();
    }
    if (name === 'paste') editor.focus();
    if (github) repo.focus();
    if (location.protocol !== 'file:' && github !== (location.hash === '#github')) {
      const url = new URL(location.href);
      url.hash = github ? 'github' : '';
      history.replaceState(null, '', url);
    }
  }

  function message(id, text = '') {
    $(id).hidden = !text;
    $(id).textContent = text;
  }

  function updateDownload() {
    $('downloadBtn').disabled = !table || busy;
    $('downloadBtn').querySelector('span').textContent = busy ? 'Preparing workbook…' : 'Download Excel';
    $('jump').hidden = !table;
  }

  function describeInput() {
    const size = editor.value.length;
    const hasInput = Boolean(file || size);
    $('charCount').textContent = size.toLocaleString() + (size === 1 ? ' character' : ' characters');
    $('fileDetails').hidden = !hasInput;
    $('noFile').hidden = hasInput;
    $('fileName').textContent = file?.name || 'Pasted JSON';
    $('fileSize').textContent = file ? (file.size < 1024 ? file.size + ' bytes' : (file.size / 1024).toLocaleString(undefined, {maximumFractionDigits: 1}) + ' KB') : $('charCount').textContent;
    $('browse').querySelector('span').textContent = hasInput ? 'Replace file' : 'Browse files';
    $('clearBtn').hidden = github ? !repo.value : !hasInput;
    $('sampleBtn').hidden = !$('clearBtn').hidden;
  }

  function blank(title = 'Your table will appear here', body = github ? 'Load issues to preview your spreadsheet.' : 'Add JSON to see a live preview.') {
    table = null;
    $('result').hidden = true;
    $('empty').hidden = false;
    $('emptyTitle').textContent = title;
    $('emptyBody').textContent = body;
    document.querySelector('thead').replaceChildren();
    document.querySelector('tbody').replaceChildren();
    updateDownload();
  }

  function preview({columns, rows}) {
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
        if (github && key === 'Issue') {
          const link = document.createElement('a');
          link.href = 'https://github.com/' + issueRepo + '/issues/' + record[i];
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
    $('dimensions').textContent = count(rows.length, github ? 'issue' : 'row') + ' · ' + count(columns.length, 'column');
    $('slice').textContent = rows.length > maxRows || columns.length > maxColumns
      ? 'Showing ' + Math.min(maxRows, rows.length) + ' × ' + titles.length : '';
    $('empty').hidden = true;
    $('result').hidden = false;
    document.querySelector('.table-wrap').scrollTo(0, 0);
  }

  function refresh() {
    message('exportProblem');
    message('problem');
    if (!sources.length) return;
    try {
      table = JsonTable.convert(sources[selected].data, options);
      preview(table);
    } catch (error) {
      blank('No table to preview', 'Check your data and export options.');
      message('problem', error.message);
      if (sources.length > 1) {
        $('empty').hidden = true;
        $('result').hidden = false;
        $('dimensions').textContent = 'No rows to export. Try another source.';
        $('slice').textContent = '';
      }
    }
    updateDownload();
  }

  function parseInput() {
    const raw = editor.value;
    if (!raw.trim()) {
      if (file) message('problem', 'This file is empty. Choose a JSON file with data.');
      blank();
      return;
    }
    try {
      documentValue = JsonTable.parse(raw);
      sources = JsonTable.sources(documentValue);
      selected = 0;
      $('format').disabled = false;
      $('dataset').replaceChildren();
      sources.forEach(({label}, i) => $('dataset').add(new Option(label, i)));
      $('sourceRow').hidden = sources.length < 2;
      refresh();
    } catch (error) {
      const position = error.message.match(/line \d+ column \d+/i);
      const location = position ? ' at ' + position[0] : '';
      message('problem', error instanceof SyntaxError
        ? 'Invalid JSON' + location + '. Check quotes, commas and brackets.'
        : error.message);
      blank('Waiting for valid JSON', 'Correct the input to preview the table.');
    }
  }

  function resetPreview() {
    clearTimeout(pending);
    controller?.abort();
    controller = null;
    issueRepo = '';
    $('githubNote').textContent = githubNote;
    issueButton();
    version++;
    sources = [];
    documentValue = undefined;
    $('format').disabled = true;
    message('problem');
    message('exportProblem');
    $('toast').hidden = true;
    describeInput();
    blank();
  }

  function changeText(text, upload = null) {
    file = upload;
    editor.value = text;
    resetPreview();
    parseInput();
  }

  function issueButton() {
    $('loadIssues').querySelector('span').textContent = controller ? 'Cancel' : issueRepo ? 'Refresh issues' : 'Load issues';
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
    const state = $('issueState').value;
    try {
      const data = await GitHubIssues.load(repo.value, {
        state, limit: Number($('issueLimit').value), signal,
        onProgress(page, count) {
          $('githubNote').textContent = 'Loading page ' + page + ' from GitHub…';
          blank('Loading issues…', count.toLocaleString() + ' found so far');
        }
      });
      if (signal.aborted) return;
      if (data.remaining !== null) {
        $('githubNote').textContent = 'Pull requests excluded · ' + data.remaining + ' GitHub requests left this hour';
      }
      if (!data.rows.length) {
        blank('No matching issues', 'Try another state or repository.');
        return;
      }
      issueRepo = data.repo;
      sources = [{data: data.rows}];
      selected = 0;
      $('sourceRow').hidden = true;
      refresh();
    } catch (error) {
      if (signal.aborted) return;
      blank('Could not load issues', 'No data was exported.');
      message('problem', error instanceof TypeError ? 'Could not reach GitHub. Check your connection and try again.' : error.message);
    } finally {
      if (!signal.aborted) {
        controller = null;
        if (!issueRepo) $('githubNote').textContent = githubNote;
        issueButton();
      }
    }
  };

  $('sampleBtn').onclick = () => {
    if (github) {
      repo.value = 'pandas-dev/pandas';
      $('issueState').value = 'open';
      $('issueLimit').value = '25';
      githubForm.requestSubmit();
      return;
    }
    changeText(JSON.stringify(sample, null, 2));
    mode('paste');
    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
  };
  $('clearBtn').onclick = () => {
    Object.assign(options, defaults);
    if (github) {
      options.sheetName = 'Issues';
      githubForm.reset();
      resetPreview();
      repo.focus();
      return;
    }
    changeText('');
    mode('upload');
    $('browse').focus();
  };
  $('pasteTab').onclick = () => mode('paste');
  $('uploadTab').onclick = () => mode('upload');
  $('githubTab').onclick = () => mode('github');
  $('format').onclick = () => {
    if (!sources.length) return;
    editor.value = JSON.stringify(documentValue, null, 2);
    describeInput();
    editor.focus();
    editor.setSelectionRange(0, 0);
    editor.scrollTop = 0;
  };
  editor.addEventListener('input', () => {
    file = null;
    resetPreview();
    pending = setTimeout(parseInput, 160);
  });
  $('dataset').onchange = event => {
    selected = Number(event.target.value);
    refresh();
  };
  $('jump').onclick = () => $('outputPanel').scrollIntoView({block: 'center'});

  async function loadFiles(files) {
    if (!files.length) return;
    if (files.length !== 1) return notice('Drop one JSON file at a time.');
    const incoming = files[0];
    if (!/\.json$/i.test(incoming.name) && incoming.type !== 'application/json') {
      return notice('Choose a .json file, or paste the JSON text.');
    }
    mode('upload');
    editor.value = '';
    file = incoming;
    resetPreview();
    const request = version;
    blank('Reading JSON…', 'Preparing the table on your device.');
    try {
      const text = await incoming.text();
      if (request === version) changeText(text, incoming);
    } catch {
      if (request === version) {
        blank();
        message('problem', 'Unable to read this file. Try another file or paste its contents.');
      }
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
    if (github) return issueRepo ? issueRepo.replace('/', '-') + '-' + $('issueState').value + '-issues' : 'github-issues';
    return file?.name.replace(/\.json$/i, '') || 'data';
  }
  $('settingsBtn').onclick = () => {
    message('nameError');
    for (const [id, value] of Object.entries(options)) $(id).value = value;
    $('outName').value = options.outName || defaultName();
    $('options').showModal();
  };
  $('optionsForm').onsubmit = event => {
    event.preventDefault();
    const name = $('outName').value.trim().replace(/\.xlsx$/i, '').trim();
    const sheet = $('sheetName').value.trim();
    if (!name || /[\\/:*?"<>|\x00-\x1f]/.test(name)) return message('nameError', 'Enter a file name without special path characters.');
    if (!sheet || /[\\/?*:[\]\x00-\x1f]|^'|'$|^history$/i.test(sheet)) return message('nameError', 'Use a valid sheet name without / \\ ? * : [ ] or surrounding apostrophes.');
    Object.assign(options, {outName: name === defaultName() ? '' : name, sheetName: sheet, arrays: $('arrays').value, separator: $('separator').value});
    $('options').close();
    if (sources.length) refresh();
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

  $('downloadBtn').onclick = async () => {
    if (!table || busy) return;
    const snapshot = table;
    busy = true;
    message('exportProblem');
    updateDownload();
    try {
      const bytes = await XlsxWriter.create({...snapshot, sheetName: options.sheetName, issueLinks: github});
      if (snapshot !== table) return; // Never export stale data after a change.
      const blob = new Blob([bytes], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = (options.outName || defaultName()) + '.xlsx';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      notice('Workbook ready · ' + link.download);
    } catch (error) {
      if (snapshot === table) message('exportProblem', error.message || 'Could not create this workbook.');
    } finally {
      busy = false;
      updateDownload();
    }
  };
  function followLink() {
    if (location.hash === '#github') mode('github');
    else if (github) mode('upload');
  }

  resetPreview();
  window.addEventListener('hashchange', followLink);
  followLink();
})();
