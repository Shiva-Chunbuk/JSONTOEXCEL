// SpreadsheetML writer. Works in a browser or Node without a CDN.
(function () {
  'use strict';

  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const githubUrl = /^https:\/\/github\.com\/[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*\/(?!\.{1,2}\/)[\w.-]+\/(?:issues|pull)\/[1-9]\d*$/;
  const invalidName = /[\\/?*:[\]\x00-\x1f\ud800-\udfff\ufffe\uffff]/gu;
  const contentTypes = overrides => `<Types xmlns="${pkg}/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/>
    ${overrides}
    <Override PartName="/xl/styles.xml" ContentType="${mime}.styles+xml"/>
  </Types>`;

  const styles = `<styleSheet xmlns="${spreadsheet}">
    <fonts count="3">
      <font><sz val="11"/><name val="Calibri"/></font>
      <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
      <font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font>
    </fonts>
    <fills count="3">
      <fill><patternFill patternType="none"/></fill>
      <fill><patternFill patternType="gray125"/></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FF183763"/><bgColor indexed="64"/></patternFill></fill>
    </fills>
    <borders count="1"><border/></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="3">
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
      <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
        <alignment vertical="center"/>
      </xf>
      <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    </cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;

  function xmlText(value) {
    // Excel interprets _xHHHH_ escapes. Protect literal sequences first.
    return value.replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,
        ch => '_x' + ch.charCodeAt(0).toString(16).padStart(4, '0') + '_')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/\r/g, '&#13;');
  }

  function columnName(n) {
    let name = '';
    while (n > 0) {
      n--;
      name = String.fromCharCode(65 + n % 26) + name;
      n = Math.floor(n / 26);
    }
    return name;
  }

  function cell(ref, value, style) {
    if (value == null) return '';
    if (typeof value === 'boolean') return `<c r="${ref}" t="b"><v>${+value}</v></c>`;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new Error(`Cell ${ref} is not a finite number.`);
      // Preserve numbers beyond Excel's range or 15-digit precision as text.
      const magnitude = Math.abs(value);
      if (value === 0 || (magnitude >= 2.2251e-308 && magnitude < 1e308 &&
          Number(value.toPrecision(15)) === value)) {
        return `<c r="${ref}"><v>${value}</v></c>`;
      }
      value = String(value);
    }
    if (typeof value !== 'string') throw new Error(`Flatten the nested value in cell ${ref} first.`);
    if (value.length > 32767) throw new Error(`Cell ${ref} exceeds Excel’s 32,767-character limit.`);
    if ((value.match(/\n/g) || []).length > 253) throw new Error(`Cell ${ref} exceeds Excel’s 253 line feeds.`);
    if (/[\ud800-\udfff]/u.test(value)) throw new Error(`Cell ${ref} contains invalid Unicode.`);
    // Always emit strings as literal text, including values starting with =, +, - or @.
    return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
  }

  function* worksheet(columns, rows, links) {
    const letters = columns.map((_, index) => columnName(index + 1));
    const range = `A1:${letters[letters.length - 1]}${rows.length + 1}`;
    const sample = rows.slice(0, 100);
    const widths = columns.map((title, index) => {
      let width = Math.max(12, title.length + 5);
      for (const row of sample) width = Math.max(width, String(row?.[index] ?? '').length + 2);
      return `<col min="${index + 1}" max="${index + 1}" width="${Math.min(60, width)}" customWidth="1"/>`;
    });
    yield `<worksheet xmlns="${spreadsheet}" xmlns:r="${office}">
      <dimension ref="${range}"/>
      <sheetViews><sheetView workbookViewId="0">
        <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      </sheetView></sheetViews>
      <cols>${widths.join('')}</cols><sheetData>`;

    // Stream small XML chunks so larger exports don't require a single giant string.
    let chunk = '';
    for (let i = 0; i <= rows.length; i++) {
      const values = i === 0 ? columns : rows[i - 1];
      if (!Array.isArray(values) || values.length !== columns.length) {
        throw new Error(`Row ${i + 1} needs ${columns.length} columns.`);
      }
      chunk += i === 0 ? '<row r="1" ht="24" customHeight="1">' : `<row r="${i + 1}">`;
      for (let j = 0; j < values.length; j++) {
        const ref = letters[j] + (i + 1);
        chunk += cell(ref, values[j], i === 0 ? 1 : links.size && links.has(ref) ? 2 : 0);
        if (chunk.length >= 65536) {
          yield chunk;
          chunk = '';
        }
      }
      chunk += '</row>';
    }
    yield `${chunk}</sheetData><autoFilter ref="${range}"/>`;
    if (links.size) {
      const refs = Array.from(links.keys(), (ref, i) => `<hyperlink ref="${ref}" r:id="rId${i + 1}"/>`);
      yield `<hyperlinks>${refs.join('')}</hyperlinks>`;
    }
    yield '</worksheet>';
  }

  const encoder = new TextEncoder();
  const crcTable = Uint32Array.from({length: 256}, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });

  async function encodePart(xml) {
    const parts = (typeof xml === 'string' ? [xml] : xml)[Symbol.iterator]();
    let crc = -1;
    let size = 0;
    const raw = new ReadableStream({
      pull(controller) {
        const next = parts.next();
        if (next.done) return controller.close();
        const bytes = encoder.encode(next.value);
        size += bytes.length;
        if (size > 0xffffffff) throw new Error('Sheet exceeds the 4 GB ZIP limit. Split the data first.');
        for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
        controller.enqueue(bytes);
      }
    });
    let compressor;
    try {
      compressor = new CompressionStream('deflate-raw');
    } catch {
      // Older browsers can still produce a valid uncompressed ZIP.
    }
    const stream = compressor ? raw.pipeThrough(compressor) : raw;
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return {bytes, size, crc: ~crc, method: compressor ? 8 : 0};
  }

  // The OOXML package is a ZIP with fixed ASCII paths.
  async function zip(files) {
    const count = Object.keys(files).length;
    if (count > 65535) throw new Error('Too many sheets for one ZIP. Split the workbook first.');
    const chunks = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const [path, xml] of Object.entries(files)) {
      const name = encoder.encode(path);
      const part = await encodePart(xml);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(8, part.method, true);
      local.setUint16(12, 33, true); // Earliest DOS date, 1980-01-01
      local.setUint32(14, part.crc, true);
      local.setUint32(18, part.bytes.length, true);
      local.setUint32(22, part.size, true);
      local.setUint16(26, name.length, true);
      const header = new Uint8Array(local.buffer);
      chunks.push(header, name, part.bytes);

      const entry = new DataView(new ArrayBuffer(46));
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      new Uint8Array(entry.buffer).set(header.subarray(4), 6);
      entry.setUint32(42, offset, true);
      directory.push(new Uint8Array(entry.buffer), name);
      directorySize += entry.byteLength + name.length;
      offset += header.length + name.length + part.bytes.length;
    }
    const total = offset + directorySize + 22;
    if (total > 0xffffffff) throw new Error('Workbook exceeds the 4 GB ZIP limit. Split the data first.');
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, count, true);
    end.setUint16(10, count, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    const out = new Uint8Array(total);
    let position = 0;
    for (const bytes of [...chunks, ...directory, new Uint8Array(end.buffer)]) {
      out.set(bytes, position);
      position += bytes.length;
    }
    return out;
  }

  function sheetNames(names) {
    const used = new Set(['HISTORY']);
    const next = new Map();
    return names.map(value => {
      const base = String(value ?? '').replace(invalidName, ' ').replace(/^[\s']+/, '').slice(0, 31) || 'Data';
      const key = base.toUpperCase();
      let name, number = next.get(key) || 1;
      do {
        const suffix = number === 1 ? '' : ` (${number})`;
        // Truncation can leave a dangling surrogate or apostrophe at the end.
        name = base.slice(0, 31 - suffix.length).replace(/[\ud800-\udbff\s']+$/, '') + suffix;
        number++;
      } while (used.has(name.toUpperCase()));
      used.add(name.toUpperCase());
      next.set(key, number);
      return name;
    });
  }

  function addSheet(files, id, {columns, rows, issueLinks}) {
    if (!Array.isArray(columns) || !columns.length || columns.length > 16384 ||
        !columns.every(name => typeof name === 'string')) {
      throw new Error('Provide between 1 and 16,384 column names.');
    }
    if (!Array.isArray(rows) || rows.length > 1048575) {
      throw new Error('Excel supports 1,048,575 data rows plus the header.');
    }
    const links = new Map();
    const urlColumn = issueLinks === true ? columns.indexOf('URL') : -1;
    if (urlColumn !== -1) {
      const letter = columnName(urlColumn + 1);
      rows.forEach((row, i) => {
        const value = row?.[urlColumn];
        if (typeof value === 'string' && githubUrl.test(value)) links.set(letter + (i + 2), value);
      });
    }
    files[`xl/worksheets/sheet${id}.xml`] = worksheet(columns, rows, links);
    if (links.size) {
      const targets = Array.from(links.values(), (url, i) =>
        `<Relationship Id="rId${i + 1}" Type="${office}/hyperlink" Target="${url}" TargetMode="External"/>`);
      files[`xl/worksheets/_rels/sheet${id}.xml.rels`] = `<Relationships xmlns="${pkg}/relationships">${targets.join('')}</Relationships>`;
    }
  }

  async function create(input) {
    const {sheets = [input], sheetName = 'Data'} = input;
    if (!Array.isArray(sheets) || !sheets.length || sheets.includes(undefined) || sheets.includes(null)) {
      throw new Error('Provide at least one sheet. Each sheet needs columns and rows.');
    }
    if (input.sheets === undefined && (typeof sheetName !== 'string' || !sheetName.trim() ||
        sheetName.length > 31 || sheetName.match(invalidName) || /^'|'$|^history$/iu.test(sheetName))) {
      throw new Error('Choose a valid Excel sheet name of 1–31 characters.');
    }
    const names = input.sheets === undefined ? [sheetName] : sheetNames(sheets.map(sheet => sheet.sheetName));
    const files = {'xl/styles.xml': styles};
    const overrides = [], tabs = [], relationships = [];
    sheets.forEach((sheet, i) => {
      const id = i + 1;
      addSheet(files, id, sheet);
      overrides.push(`<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="${mime}.worksheet+xml"/>`);
      tabs.push(`<sheet name="${xmlText(names[i])}" sheetId="${id}" r:id="rId${id}"/>`);
      relationships.push(`<Relationship Id="rId${id}" Type="${office}/worksheet" Target="worksheets/sheet${id}.xml"/>`);
    });
    files['[Content_Types].xml'] = contentTypes(overrides.join(''));
    files['_rels/.rels'] = `<Relationships xmlns="${pkg}/relationships">
      <Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/>
    </Relationships>`;
    files['xl/workbook.xml'] = `<workbook xmlns="${spreadsheet}" xmlns:r="${office}">
      <sheets>${tabs.join('')}</sheets>
    </workbook>`;
    files['xl/_rels/workbook.xml.rels'] = `<Relationships xmlns="${pkg}/relationships">
      ${relationships.join('')}
      <Relationship Id="rId${sheets.length + 1}" Type="${office}/styles" Target="styles.xml"/>
    </Relationships>`;
    return zip(files);
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {create, sheetNames};
  else globalThis.XlsxWriter = {create, sheetNames};
})();
