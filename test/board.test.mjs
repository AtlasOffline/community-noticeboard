import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const index = read('dist/index.html');
const editor = read('editor.html');
const data = read('dist/notices.js');
const helper = read('dist/notice-data.js');
const store = new Script(helper + '\nNoticeData').runInNewContext({URL});

test('notices.js contains a board the volunteer editor can reopen', () => {
  const { name, contact, notices } = store.parse(data);
  assert.ok(name.trim());
  assert.match(contact, /^[^\s@]+@[^\s@]+$/);
  assert.ok(Array.isArray(notices));
  const categories = [...editor.matchAll(/<option>([^<]+)<\/option>/g)].map(match => match[1]);
  assert.deepEqual([...store.categories], categories);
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
  assert.match(index, /src="\.\/notice-data\.js"[\s\S]+src="\.\/notices\.js"[\s\S]+src="\.\/board\.js"/);
  assert.match(editor, /src="\.\/dist\/notice-data\.js"[\s\S]+src="\.\/dist\/notices\.js"/);
});

test('public scripts and the inline editor script parse without a browser', () => {
  new Script(data, { filename: 'notices.js' });
  new Script(read('dist/board.js'), { filename: 'board.js' });
  new Script(editor.match(/<script>([\s\S]+?)<\/script>/)[1], { filename: 'editor.html' });
});

const fixture = {
  name: 'Example village', contact: 'clerk@example.org',
  notices: [{id:'example', title:'Example', summary:'Public session', category:'Meetings', date:'2032-02-29'}],
};

test('a volunteer can reopen empty boards and export punctuation and multiline text intact', () => {
  const board = structuredClone(fixture);
  board.notices[0].details = "We’re open.\nBring A&B <notes>.";
  const file = store.serialize(board);
  assert.ok(!file.includes('<notes>'));
  assert.equal(JSON.stringify(store.parse(file)), JSON.stringify(board));
  board.notices = [];
  assert.equal(store.parse(store.serialize(board)).notices.length, 0);
});

test('editor rejects extra private fields, malformed values and duplicate links', () => {
  for (const override of [{staffNote:'internal'}, {time:'25:00'}, {id:'one two'},
    {date:'2033-02-29'}, {expires:'2032-06-31'}, {title:' '}, {pinned:'yes'}]) {
    const board = structuredClone(fixture);
    Object.assign(board.notices[0], override);
    assert.throws(() => store.parse(JSON.stringify(board)));
    assert.throws(() => store.serialize(board));
  }
  assert.throws(() => store.parse(data + '\nalert(1)'));
  assert.equal(store.validBoard({...fixture, notices:[...fixture.notices, ...fixture.notices]}), false);
});

test('expiry is inclusive and independent of the start date', () => {
  const rows = [
    {id:'active', date:'2032-07-02', expires:'2032-07-03'},
    {id:'past', date:'2032-07-01', expires:'2032-07-02'},
    {id:'open', date:'2032-06-01'},
  ];
  assert.deepEqual(store.visible(rows,'2032-07-03').map(n => n.id), ['open','active']);
  assert.deepEqual(store.visible(rows,'2032-07-04').map(n => n.id), ['open']);
  assert.equal(rows.length, 3);
});

test('upcoming events skip earlier meetings today and use local calendar time', () => {
  const now = new Date(2032, 6, 3, 12, 30);
  const today = store.dateKey(now);
  assert.equal(today, '2032-07-03');
  const rows = ['12:29','12:30','12:31'].map(time => ({category:'Events',date:today,time}));
  assert.deepEqual(store.upcoming(rows,now).map(n => n.time), ['12:30','12:31']);
});

test('notice links keep the hosting folder and leave private query values behind', () => {
  const url = 'https://guest:example@example.org/village/notices/?session=temporary#notice-other';
  assert.equal(store.shareLink(url, 'new'), 'https://example.org/village/notices/#notice-new');
});
