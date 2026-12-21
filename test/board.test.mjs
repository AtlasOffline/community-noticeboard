import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const index = read('dist/index.html');
const editor = read('editor.html');
const data = read('dist/notices.js');

test('notices.js contains a board the volunteer editor can reopen', () => {
  const assignment = data.match(/^\s*window\.NOTICE_BOARD\s*=\s*([\s\S]+?)\s*;?\s*$/);
  assert.ok(assignment);
  const { name, contact, notices } = JSON.parse(assignment[1]);
  assert.ok(name.trim());
  assert.match(contact, /^[^\s@]+@[^\s@]+$/);
  assert.ok(Array.isArray(notices));
  const categories = [...editor.matchAll(/<option>([^<]+)<\/option>/g)].map(match => match[1]);
  const ids = new Set();
  for (const n of notices) {
    assert.match(n.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(n.id), 'Duplicate notice link ' + n.id);
    ids.add(n.id);
    assert.ok(n.title.trim() && n.summary.trim(), n.id);
    assert.ok(categories.includes(n.category), n.id);
    for (const date of n.expires ? [n.date, n.expires] : [n.date]) {
      assert.equal(new Date(date).toISOString().slice(0, 10), date, n.id);
    }
    if (n.time) assert.match(n.time, /^([01]\d|2[0-3]):[0-5]\d$/);
    if ('pinned' in n) assert.equal(typeof n.pinned, 'boolean');
  }
});

test('public assets resolve inside a static subfolder', () => {
  const base = new URL('https://example.invalid/neighbors/notices/');
  const references = [
    ...index.matchAll(/(?:src|href)="([^"#]+)"/g),
    ...read('dist/board.css').matchAll(/url\(["']?([^"')]+)["']?\)/g),
  ];
  for (const [, ref] of references) {
    const asset = new URL(ref, base);
    assert.ok(asset.href.startsWith(base.href), ref);
    assert.ok(read('dist/' + asset.pathname.slice(base.pathname.length)).length, ref);
  }
  assert.match(index, /src="\.\/notices\.js"[\s\S]+src="\.\/board\.js"/);
  assert.match(editor, /src="\.\/dist\/notices\.js"/);
});

test('public scripts and the inline editor script parse without a browser', () => {
  new Script(data, { filename: 'notices.js' });
  new Script(read('dist/board.js'), { filename: 'board.js' });
  new Script(editor.match(/<script>([\s\S]+?)<\/script>/)[1], { filename: 'editor.html' });
});
