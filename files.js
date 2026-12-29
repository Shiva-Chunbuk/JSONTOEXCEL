(function () {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const worker = typeof importScripts === 'function';
  if (worker) importScripts('table.js?v=4', 'workbook.js?v=4');
  const table = node ? require('./table.js') : globalThis.JsonTable;
  const writer = node ? require('./workbook.js') : globalThis.XlsxWriter;

  async function read(file, progress) {
    if (!/\.(jsonl|ndjson)$/i.test(file.name)) {
      const data = table.parse(await file.text());
      progress(100);
      return data;
    }
    const decoder = new TextDecoder(), rows = [];
    let pending = '', number = 0, bytes = 0, last = 0;
    function add(line) {
      number++;
      if (!line.trim()) return;
      if (rows.length === 1048575) throw new Error('Excel supports up to 1,048,575 data rows.');
      rows.push(table.parseLine(line, number));
    }
    for await (const chunk of file.stream()) {
      const lines = decoder.decode(chunk, {stream: true}).split('\n');
      lines[0] = pending + lines[0];
      pending = lines.pop();
      for (const line of lines) add(line);
      bytes += chunk.byteLength;
      const percent = Math.min(99, Math.floor(100 * bytes / file.size));
      if (percent > last) {
        last = percent;
        progress(percent);
      }
    }
    add(pending + decoder.decode());
    progress(100);
    return rows;
  }

  const tasks = {read, xlsx: payload => writer.create(payload)};
  if (worker) {
    globalThis.onmessage = async ({data: {task, payload}}) => {
      try {
        const result = await tasks[task](payload, progress => postMessage({progress}));
        postMessage({result}, task === 'xlsx' ? [result.buffer] : []);
      } catch (err) {
        postMessage({error: err.message});
      }
    };
    return;
  }

  const script = globalThis.document?.currentScript?.src;
  function run(task, payload, large, progress = () => {}) {
    const direct = () => tasks[task](payload, progress);
    if (!large || !script || location.protocol === 'file:' || typeof Worker === 'undefined') return direct();
    let thread;
    try { thread = new Worker(script); }
    catch { return direct(); }
    return new Promise((resolve, reject) => {
      thread.onmessage = ({data}) => {
        if ('progress' in data) progress(data.progress);
        else if ('error' in data) reject(new Error(data.error));
        else resolve(data.result);
      };
      thread.onerror = event => {
        event.preventDefault();
        resolve(direct());
      };
      thread.postMessage({task, payload});
    }).finally(() => thread.terminate());
  }

  const api = {
    read: (file, progress) => run('read', file, file.size >= 2 * 1024 * 1024, progress),
    xlsx(payload) {
      const sheets = Array.isArray(payload.sheets) ? payload.sheets : [payload];
      const count = sheets.reduce((total, sheet) => total + (sheet?.rows?.length || 0), 0);
      return run('xlsx', payload, count >= 20000);
    }
  };
  if (node) module.exports = api;
  else globalThis.LocalFiles = api;
})();
