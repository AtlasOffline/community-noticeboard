import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

const source = readFileSync(new URL('../dist/notice-data.js', import.meta.url), 'utf8');
const { calendarFile } = new Script(source + '\nNoticeData').runInNewContext();
const notice = {
  id:'garden-day', category:'Events', title:'Garden day', date:'2032-02-29',
  summary:'Bring a shovel.', details:'Meet at the gate.', location:'Village Green',
};
const now = new Date('2032-02-16T20:30:22.765-05:00');
const properties = item => calendarFile(item, now).replaceAll('\r\n ', '').split('\r\n');

test('an all-day notice includes the full date, with a UTC export stamp and no expiry metadata', () => {
  const lines = properties({...notice, expires:'2032-03-22', pinned:true});
  assert.deepEqual(lines, [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AtlasOffline//Community Noticeboard//EN',
    'BEGIN:VEVENT', 'UID:community-noticeboard-garden-day', 'DTSTAMP:20320217T013022Z',
    'DTSTART;VALUE=DATE:20320229', 'DTEND;VALUE=DATE:20320301',
    'SUMMARY:Garden day', 'LOCATION:Village Green',
    'DESCRIPTION:Bring a shovel.\\n\\nMeet at the gate.',
    'END:VEVENT', 'END:VCALENDAR', '',
  ]);
});

test('a meeting retains local clock time and its identifier across edits without guessing a duration', () => {
  const meeting = {...notice, category:'Meetings', time:'18:30', location:'', details:''};
  const moved = {...meeting, title:'Open meeting', date:'2032-03-04', time:'00:00', endDate:'2032-03-04'};
  const uid = item => properties(item).find(line => line.startsWith('UID:'));
  assert.equal(uid(meeting), uid(moved));
  assert.notEqual(uid(meeting), uid({...meeting, id:'other-meeting'}));
  assert.ok(properties(meeting).includes('DTSTART:20320229T183000'));
  assert.ok(properties(moved).includes('DTSTART:20320304T000000'));
  assert.ok(properties(moved).includes('DESCRIPTION:Bring a shovel.'));
  assert.doesNotMatch(calendarFile(moved, now), /LOCATION|DTEND|DURATION|TZID/);
});

test('inclusive ranges span leap day and year boundaries in both all-day and timed exports', () => {
  const leap = {...notice, date:'2032-02-28', endDate:'2032-02-29'};
  const winter = {...notice, date:'2032-12-30', time:'09:05', endDate:'2032-12-31'};
  assert.ok(properties(leap).includes('DTEND;VALUE=DATE:20320301'));
  assert.ok(properties(winter).includes('DTSTART:20321230T090500'));
  assert.ok(properties(winter).includes('DTEND:20330101T000000'));
  assert.doesNotMatch(calendarFile({...notice,date:'9999-12-31'},now), /DTEND/);
});

test('notice text cannot introduce properties, alarms or additional events', () => {
  const entry = {...notice, title:'Talk, Q&A; A\\B\r\nBEGIN:VALARM', location:'Hall\rEND:VEVENT',
    summary:'Guest\nBEGIN:VEVENT', details:'Room\0 3\u2028ACTION:DISPLAY'};
  const lines = properties(entry);
  assert.ok(lines.includes('SUMMARY:Talk\\, Q&A\\; A\\\\B\\nBEGIN:VALARM'));
  assert.ok(lines.includes('LOCATION:Hall\\nEND:VEVENT'));
  assert.ok(lines.includes('DESCRIPTION:Guest\\nBEGIN:VEVENT\\n\\nRoom 3\\nACTION:DISPLAY'));
  assert.deepEqual(lines.filter(line => /^(BEGIN|END):/.test(line)),
    ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'END:VEVENT', 'END:VCALENDAR']);
  assert.throws(() => calendarFile({...notice, id:'day\r\nBEGIN:VALARM'}, now));
});

test('folded lines use CRLF, stay within 75 UTF-8 bytes and unfold without losing characters', () => {
  const entry = {...notice, title:'x'.repeat(66) + '🌱交流会 café '.repeat(25)};
  const file = calendarFile(entry, now);
  assert.match(file, /\r\n 🌱/);
  assert.doesNotMatch(file.replaceAll('\r\n', ''), /[\r\n]/);
  for (const line of file.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(Buffer.from(file).toString().replaceAll('\r\n ', '').includes('SUMMARY:' + entry.title));
});
