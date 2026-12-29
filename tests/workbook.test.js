'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const fs = require('node:fs');
const vm = require('node:vm');
const {create} = require('../workbook.js');

// Read the exported ZIP through its directory rather than depending on file order.
function unpack(bytes, expectedParts = 6) {
  const zip = Buffer.from(bytes);
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), expectedParts);
  let i = zip.readUInt32LE(end + 16);
  assert.equal(i + zip.readUInt32LE(end + 12), end);
  const parts = {};
  while (i < end) {
    assert.equal(zip.readUInt32LE(i), 0x02014b50);
    const offset = zip.readUInt32LE(i + 42);
    assert.equal(zip.readUInt32LE(offset), 0x04034b50);
    const size = zip.readUInt16LE(i + 28);
    const name = zip.toString('utf8', i + 46, i + 46 + size);
    const start = offset + 30 + size;
    assert.equal(zip.toString('utf8', offset + 30, start), name);
    const payload = zip.subarray(start, start + zip.readUInt32LE(i + 20));
    const raw = zip.readUInt16LE(i + 10) === 8 ? zlib.inflateRawSync(payload) : payload;
    assert.equal(raw.length, zip.readUInt32LE(i + 24));
    if (zlib.crc32) assert.equal(zlib.crc32(raw), zip.readUInt32LE(i + 16));
    parts[name] = raw.toString('utf8');
    i += 46 + size;
  }
  assert.equal(i, end);
  return parts;
}

const sheet = 'xl/worksheets/sheet1.xml';
const sheetRels = 'xl/worksheets/_rels/sheet1.xml.rels';

test('links only exact GitHub issue and PR URLs in the URL column when enabled', async () => {
  const first = 'https://github.com/Example-org/my.repo_2-a/issues/123';
  const last = 'https://github.com/owner/repo/pull/8';
  const parts = unpack(await create({
    columns: ['Title', 'URL'], issueLinks: true,
    rows: [[last, first], ['No link', null], ['PR', last]]
  }), 7);
  const xml = parts[sheet];
  assert.match(xml, /xmlns:r="http:\/\/schemas.openxmlformats.org\/officeDocument\/2006\/relationships"/);
  assert.ok(xml.includes(`<c r="B2" t="inlineStr" s="2"><is><t xml:space="preserve">${first}</t>`));
  assert.ok(xml.includes(`<c r="A2" t="inlineStr"><is><t xml:space="preserve">${last}</t>`));
  assert.match(parts['xl/styles.xml'], /<font><u\/><sz val="11"\/><color rgb="FF0563C1"/);
  assert.deepEqual(xml.match(/<hyperlink [^>]+>/g), [
    '<hyperlink ref="B2" r:id="rId1"/>', '<hyperlink ref="B4" r:id="rId2"/>'
  ]);
  const type = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink';
  assert.deepEqual(parts[sheetRels].match(/<Relationship [^>]+>/g), [first, last].map((url, i) =>
    `<Relationship Id="rId${i + 1}" Type="${type}" Target="${url}" TargetMode="External"/>`));
  assert.doesNotMatch(xml, /<f[ >]/);
});

test('keeps links opt-in and ignores lookalikes, extra URL components and formulas', async () => {
  const url = 'https://github.com/owner/repo/issues/123';
  const invalid = [
    url.replace('https:', 'http:'), url.replace('github.com', 'github.com.example'),
    url.replace('issues', 'pulls'), url.replace('repo', '..'), url.replace('123', '0'),
    url + '/', url + '?a=1', url + '#comment', url + '\n', ' ' + url, `=HYPERLINK("${url}")`
  ];
  for (const input of [
    {columns: ['URL'], rows: [[url]]},
    {columns: ['url'], rows: [[url]], issueLinks: true},
    {columns: ['URL'], rows: invalid.map(value => [value]), issueLinks: true}
  ]) {
    const parts = unpack(await create(input));
    assert.equal(parts[sheetRels], undefined);
    assert.doesNotMatch(parts[sheet], /<hyperlink| s="2"|<f[ >]/);
  }
});

test('exports typed cells, escaped XML, literal formulas and styled headers', async () => {
  const bytes = await create({
    sheetName: 'A & "B"',
    columns: ['name', 'total', 'flag', 'missing', 'notes'],
    rows: [[' भारत 🌏 <&> ', -1.25, true, null, '=1+1'], ['0012', 0, false, '', '+42']]
  });
  assert.ok(bytes instanceof Uint8Array);
  const parts = unpack(bytes);
  assert.match(parts['xl/workbook.xml'], /name="A &amp; &quot;B&quot;"/);
  assert.match(parts['xl/styles.xml'], /<fgColor rgb="FF183763"/);
  const xml = parts[sheet];
  assert.match(xml, /<pane ySplit="1"[^>]+state="frozen"/);
  assert.match(xml, /<autoFilter ref="A1:E3"/);
  assert.match(xml, /r="A1" t="inlineStr" s="1"/);
  assert.ok(xml.includes('xml:space="preserve"> भारत 🌏 &lt;&amp;&gt; </t>'));
  assert.ok(xml.includes('<c r="B2"><v>-1.25</v>'));
  assert.ok(xml.includes('<c r="B3"><v>0</v>'));
  assert.ok(xml.includes('<c r="C2" t="b"><v>1</v>'));
  assert.ok(xml.includes('<c r="C3" t="b"><v>0</v>'));
  assert.doesNotMatch(xml, /r="D2"/);
  assert.match(xml, /r="D3" t="inlineStr"/);
  assert.ok(xml.includes('>0012</t>'));
  assert.ok(xml.includes('>=1+1</t>'));
  assert.ok(xml.includes('>+42</t>'));
  assert.doesNotMatch(xml, /<f[ >]/);
});

test('preserves text escapes and high precision numbers as text', async () => {
  const parts = unpack(await create({
    columns: ['text'],
    rows: [['\u0000_x000A_\r\n'], [1234567890123456], [1e-310], ['x'.repeat(32767)]]
  }));
  assert.ok(parts[sheet].includes('_x0000__x005F_x000A_&#13;\n'));
  assert.ok(parts[sheet].includes('>1234567890123456</t>'));
  assert.ok(parts[sheet].includes('>1e-310</t>'));
  assert.ok(parts[sheet].includes('x'.repeat(32767)));
});

test('supports multiple XML chunks and column addresses through XFD', async () => {
  const columns = Array.from({length: 16384}, (_, i) => 'field' + i);
  const xml = unpack(await create({columns, rows: [columns]}))[sheet];
  for (const address of ['A', 'Z', 'AA', 'ZZ', 'AAA', 'XFD']) {
    assert.ok(xml.includes(`r="${address}2"`));
  }
  assert.match(xml, /<autoFilter ref="A1:XFD2"/);
});

test('script tag mode works offline without CompressionStream', async () => {
  const context = {TextEncoder, ReadableStream, Response};
  vm.runInNewContext(fs.readFileSync(require.resolve('../workbook.js'), 'utf8'), context);
  const parts = unpack(await context.XlsxWriter.create({columns: ['id'], rows: []}));
  assert.ok(parts['xl/workbook.xml'].includes('name="Data"'));
  assert.ok(parts[sheet].includes('ref="A1:A1"'));
});

test('rejects Excel limits and invalid inputs instead of losing data', async () => {
  const valid = {columns: ['id'], rows: [[1]]};
  for (const sheetName of ['', ' ', 'a'.repeat(32), 'A/B', 'a\\b', '[A]', 'A?', 'a:b', '*', "'a", "b'", 'history']) {
    await assert.rejects(create({...valid, sheetName}), /sheet name/);
  }
  await assert.rejects(create({...valid, columns: []}), /16,384/);
  await assert.rejects(create({...valid, columns: Array(16385)}), /16,384/);
  await assert.rejects(create({...valid, rows: Array(1048576)}), /1,048,575/);
  await assert.rejects(create({...valid, rows: [[1, 2]]}), /Row 2/);
  for (const invalid of ['a'.repeat(32768), '\n'.repeat(254), '\ud800', Infinity, NaN, {}]) {
    await assert.rejects(create({...valid, rows: [[invalid]]}), /[Cc]ell A2/);
  }
});
