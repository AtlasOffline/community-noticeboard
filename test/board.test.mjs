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

// Exercise the real editor handlers without a browser or filesystem downloads.
function openEditor() {
  const board = structuredClone(fixture);
  const prompts = [], files = [], downloads = [];
  let unload;
  const control = tag => ({
    value:'', append() {}, replaceChildren() {}, setAttribute() {}, focus() {},
    setCustomValidity(message) { this.validationMessage = message; },
    checkValidity() { return !this.validationMessage; },
    reportValidity() { return this.checkValidity(); },
    click() { if (tag === 'a') downloads.push(this.download); },
    classList:{toggle() {}},
  });
  const controls = Object.fromEntries([...editor.matchAll(/\bid="([^"]+)"/g)].map(([,id]) => [id,control()]));
  const fields = Object.fromEntries([...editor.matchAll(/\bname="([^"]+)"/g)].map(([,name]) => [name,control()]));
  const form = controls.editor;
  Object.assign(form, {
    elements:fields,
    reset() { for (const field of Object.values(fields)) field.value = ''; },
    reportValidity() { return Object.values(fields).every(field => field.checkValidity()); },
  });
  const state = {board, controls, fields, prompts, files, downloads, approve:true, reveals:0};
  controls['notice-actions'].scrollIntoView = () => state.reveals++;
  const script = new Script(editor.match(/<script>([\s\S]+?)<\/script>/)[1]);
  script.runInNewContext({
    window:{NOTICE_BOARD:board, addEventListener(name, fn) { if (name === 'beforeunload') unload = fn; }},
    document:{getElementById:id => controls[id], createElement:control},
    NoticeData:new Script(helper + '\nNoticeData').runInNewContext({crypto}),
    confirm(message) { prompts.push(message); return state.approve; },
    Blob, URL:{createObjectURL(file) { files.push(file); return 'blob:local'; }}, setTimeout() {},
  });
  state.edit = (name, value) => {
    fields[name].value = value;
    form.oninput({target:fields[name]});
  };
  state.submit = () => form.onsubmit({preventDefault() {}});
  state.dirty = () => {
    let warned = false;
    unload({preventDefault() { warned = true; }});
    return warned;
  };
  return state;
}

test('save and delete confirmations stay beside the actions, including past expiry warnings', () => {
  const editor = openEditor();
  const { controls, edit, submit } = editor;
  const local = controls['notice-status'];
  submit();
  assert.match(local.textContent, /saved in this tab/);
  assert.equal(controls.status.textContent, '');
  edit('expires', '2000-01-01');
  assert.equal(local.textContent, '');
  submit();
  assert.match(local.textContent, /past expiry/);
  controls.remove.onclick();
  assert.match(local.textContent, /removed/);
  assert.equal(editor.reveals, 3);
});

test('canceling a download keeps the unsaved edit private and leaves the original intact', async () => {
  const app = openEditor();
  app.edit('details', 'Unfinished notes');
  app.approve = false;
  app.controls.download.onclick();
  assert.equal(app.prompts.length, 1);
  assert.match(app.prompts[0], /include.*notices\.js/i);
  assert.doesNotMatch(app.prompts[0], /Unfinished notes/);
  assert.equal(app.files.length, 0);
  assert.equal(app.downloads.length, 0);
  assert.deepEqual(app.board, fixture);
  assert.equal(app.fields.details.value, 'Unfinished notes');
  assert.equal(app.dirty(), true);
  app.approve = true;
  app.edit('details', 'Final agenda');
  app.controls.download.onclick();
  assert.equal(app.prompts.length, 2);
  assert.deepEqual(app.downloads, ['notices.js']);
  const saved = store.parse(await app.files[0].text()).notices;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, fixture.notices[0].id);
  assert.equal(saved[0].details, 'Final agenda');
  assert.equal(app.dirty(), false);
  app.controls.download.onclick();
  assert.equal(app.prompts.length, 2, 'already saved edits need no confirmation');
});

test('a canceled new notice stays editable and is added exactly once after confirmation', async () => {
  const app = openEditor();
  app.controls.new.onclick();
  app.edit('title', 'Garden day');
  app.edit('category', 'Events');
  app.edit('date', '2032-03-01');
  app.edit('summary', 'Bring a shovel.');
  app.approve = false;
  app.controls.download.onclick();
  assert.deepEqual(app.board, fixture);
  assert.equal(app.fields.title.value, 'Garden day');
  assert.equal(app.files.length, 0);
  assert.equal(app.downloads.length, 0);
  app.approve = true;
  app.controls.download.onclick();
  app.controls.download.onclick();
  assert.equal(app.prompts.length, 2);
  assert.equal(app.files.length, 2);
  assert.equal(await app.files[0].text(), await app.files[1].text());
  const saved = store.parse(await app.files[0].text()).notices;
  assert.equal(saved.length, 2);
  assert.equal(saved[1].title, 'Garden day');
});

test('settings, form and file validation all run before confirmation or saving a draft', () => {
  for (const problem of ['settings', 'form', 'file']) {
    const app = openEditor();
    app.edit('details', 'Unfinished notes');
    if (problem === 'settings') app.controls.name.value = '  ';
    if (problem === 'form') app.edit('summary', '  ');
    if (problem === 'file') app.edit('time', '12:34:56');
    app.controls.download.onclick();
    assert.equal(app.prompts.length, 0);
    assert.equal(app.files.length, 0);
    assert.equal(app.downloads.length, 0);
    assert.deepEqual(app.board, fixture);
    assert.equal(app.fields.details.value, 'Unfinished notes');
    assert.equal(app.dirty(), true);
  }
});

test('a volunteer can reopen empty boards and export punctuation and multiline text intact', () => {
  const board = structuredClone(fixture);
  board.notices[0].details = "We’re open.\nBring A&B <notes>.";
  const file = store.serialize(board);
  assert.ok(!file.includes('<notes>'));
  assert.equal(JSON.stringify(store.parse(file)), JSON.stringify(board));
  board.notices = [];
  assert.equal(store.parse(store.serialize(board)).notices.length, 0);
});

test('editing a date range validates before export and keeps a stable ID when cleared', async () => {
  const app = openEditor();
  const { edit, controls, fields, files } = app;
  edit('endDate','2032-02-28');
  controls.download.onclick();
  assert.equal(files.length,0);
  assert.equal(app.prompts.length,0);
  assert.match(fields.endDate.validationMessage, /on or after/i);
  assert.deepEqual(app.board,fixture);
  edit('endDate','2032-03-01');
  edit('expires','2032-02-29');
  assert.match(controls['expiry-warning'].textContent,/before its end date/);
  app.submit();
  controls.download.onclick();
  const saved = store.parse(await files[0].text()).notices[0];
  assert.equal(saved.endDate,'2032-03-01');
  assert.equal(saved.expires,'2032-02-29');
  assert.equal(store.expiresEarly(saved),true);
  assert.match(controls.status.textContent,/expires before its last calendar day/);
  edit('endDate','');
  assert.equal(controls['expiry-warning'].textContent,'');
  controls.download.onclick();
  const oneDay = store.parse(await files[1].text()).notices[0];
  assert.equal(oneDay.id,saved.id);
  assert.equal('endDate' in oneDay,false);
  assert.equal(store.expiresEarly(oneDay),false);
});

test('calendar and search include the entire fictional closure and the overlapping meeting', () => {
  const { notices } = store.parse(data);
  const hits = day => Array.from(notices.filter(n => store.occursOn(n, day)),n => n.id);
  assert.deepEqual(hits('2027-06-02'),['bridge-repairs']);
  assert.deepEqual(hits('2027-06-03'),['bridge-repairs','council-june']);
  assert.deepEqual(hits('2027-06-04'),['bridge-repairs']);
  assert.deepEqual(hits('2027-06-05'),['market-opens']);
  for (const text of ['2027-06-03','June 3','Jun 03','June 3, 2027']) {
    const query = store.dateQuery(store.normalizeSearch(text));
    assert.deepEqual(Array.from(notices.filter(query),n => n.id),hits('2027-06-03'));
    assert.equal(query({date:'2027-06-30'}),false);
  }
  assert.equal(store.dateQuery('june 3, 2030')(notices[0]), false);
  assert.equal(store.dateQuery('school'), null);
  assert.equal(store.calendarEvent(notices[0]),false);
  assert.equal(store.calendarEvent(notices[1]),true);
});

test('ranges cross months, years and leap days without changing expiry or duplicating events', () => {
  const event = {...fixture.notices[0],date:'2031-12-31',endDate:'2032-03-01',time:'12:00'};
  assert.equal(store.dateQuery('feb 29')(event),true);
  assert.equal(store.dateQuery('february 30')(event),false);
  assert.equal(store.occursOn(event,'2032-01-01'),true);
  assert.equal(store.occursOn(event,'2031-12-30'),false);
  assert.equal(store.occursOn(event,'2032-03-02'),false);
  assert.match(store.dateLabel(event),/2031.*2032/);
  assert.deepEqual(store.upcoming([event],new Date(2032,2,1,23,59)),[event]);
  assert.deepEqual(store.upcoming([event],new Date(2032,2,2)),[]);
  assert.equal(store.visible([event],'2032-03-02').length,1);
  assert.equal(store.multiDay({...event,endDate:event.date}),false);
  assert.equal(store.expiresEarly({...event,expires:event.endDate}),false);
});

test('editor rejects extra private fields, malformed values and duplicate links', () => {
  for (const override of [{staffNote:'internal'}, {time:'25:00'}, {id:'one two'},
    {endDate:'2032-02-28'}, {endDate:'2032-02-30'}, {endDate:null}, {endDate:20320304},
    {date:'2033-02-29'}, {expires:'2032-06-31'}, {title:' '}, {pinned:'yes'}]) {
    const board = structuredClone(fixture);
    Object.assign(board.notices[0], override);
    assert.throws(() => store.parse(JSON.stringify(board)));
    assert.throws(() => store.serialize(board));
  }
  assert.throws(() => store.parse(data + '\nalert(1)'));
  assert.equal(store.validBoard({...fixture, notices:[...fixture.notices, ...fixture.notices]}), false);
});

test('new notices get fresh links even when a previous meeting was deleted', () => {
  // Repeat one ID to check collision handling without relying on chance.
  const sequence = [1, 1, 2, 3, 4];
  const crypto = {getRandomValues(bytes) {
    assert.ok(sequence.length);
    return bytes.fill(sequence.shift());
  }};
  const { idForNotice } = new Script(helper + '\nNoticeData').runInNewContext({crypto});
  const draft = {title:'Town Council meeting', date:'2032-02-29'};
  const first = {...draft, id:idForNotice(draft, [])};
  assert.match(first.id, /^[a-f0-9]{16}$/);
  const concurrent = idForNotice(draft, [first]);
  assert.notEqual(concurrent, first.id);
  const replacement = idForNotice(draft, []);
  assert.notEqual(replacement, first.id);
  assert.notEqual(replacement, concurrent);
  assert.match(idForNotice({...draft, title:'交流会'}, []), /^[a-f0-9]{16}$/);
});

test('renaming a draft leaves no trace of its original title in new links or exports', () => {
  const {idForNotice} = new Script(helper + '\nNoticeData').runInNewContext({crypto});
  const draft = {...fixture.notices[0], id:undefined, title:'Draft title'};
  const id = idForNotice(draft, []);
  const renamed = {...draft, id, title:'Public hearing'};
  const text = store.serialize({...fixture, notices:[renamed]});
  const link = store.shareLink('https://example.org/board/', id);
  assert.doesNotMatch(text + link, /draft/i);
  assert.equal(store.parse(text).notices[0].id, id);
  assert.equal(new URL(link).hash, '#notice-' + id);
});

test('editing a title or moving a meeting preserves its existing link', () => {
  const old = {...fixture.notices[0], id:'old-title-0123456789abcdef'};
  const moved = {...old, title:'New title', date:'2032-03-01'};
  assert.equal(store.idForNotice(moved, [old]), old.id);
});

test('search finds displayed dates and times as well as ISO dates and 24-hour times', () => {
  const item = {...fixture.notices[0], time:'18:30', location:'Library'};
  const text = store.searchText(item);
  for (const query of ['February 29, 2032', 'feb 29', '2032-02-29', '18:30', '6:30 PM',
    ' 6:30\u202fpm ', 'PUBLIC SESSION', 'Library', 'Meetings']) {
    assert.ok(text.includes(store.normalizeSearch(query)), query);
  }
  assert.ok(!text.includes('6:30 am'));
  assert.ok(!store.searchText(fixture.notices[0]).includes('invalid date'));
});

test('moving a meeting past its expiry warns without changing the saved dates', () => {
  const meeting = {...fixture.notices[0], expires:'2032-02-29'};
  assert.equal(store.expiresEarly(meeting), false);
  const moved = {...meeting, date:'2032-03-01'};
  assert.equal(store.expiresEarly(moved), true);
  const reopened = store.parse(store.serialize({...fixture, notices:[moved]})).notices[0];
  assert.equal(reopened.date, moved.date);
  assert.equal(reopened.expires, meeting.expires);
  assert.equal(store.expiresEarly(reopened), true);
  assert.equal(store.visible([reopened], moved.date).length, 0);
  assert.equal(store.expiresEarly({...moved, expires:'2032-03-02'}), false);
});

test('no early expiry warning for incomplete dates or an open-ended notice', () => {
  assert.equal(store.expiresEarly({date:'', expires:'2032-03-01'}), false);
  assert.equal(store.expiresEarly({date:'2032-03-01', expires:''}), false);
  assert.equal(store.expiresEarly(fixture.notices[0]), false);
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
  const url = new URL('https://example.org/village/notices/?session=temporary#notice-other');
  url.username = 'guest';
  url.password = 'example';
  assert.equal(store.shareLink(url.href, 'new'), 'https://example.org/village/notices/#notice-new');
});
