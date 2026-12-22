// A classic script so the editor and the board also work from file://.
const NoticeData = (() => {
  'use strict';
  const categories = ['Meetings', 'Events', 'Services', 'Roads', 'Community'];
  const fields = ['id', 'title', 'category', 'date', 'endDate', 'summary', 'details', 'time', 'location', 'pinned', 'expires'];
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const allowed = (item, keys) => item && Object.keys(item).every(key => keys.includes(key));
  const pad = n => String(n).padStart(2, '0');
  function dateKey(d) {
    return [String(d.getFullYear()).padStart(4, '0'), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
  }

  function isDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
  }

  // Block unknown fields, including unpublished notes hidden from the editor.
  function validBoard(board) {
    if (!allowed(board, ['name', 'contact', 'notices']) || !text(board.name)
        || !text(board.contact) || !/^[^\s@]+@[^\s@]+$/.test(board.contact)
        || !Array.isArray(board.notices)) return false;
    const ids = new Set();
    return board.notices.every(item => {
      if (!allowed(item, fields) || !text(item.id) || !/^[a-z0-9-]+$/.test(item.id) || ids.has(item.id)) return false;
      ids.add(item.id);
      return text(item.title) && text(item.summary) && categories.includes(item.category)
        && isDate(item.date) && (!item.expires || isDate(item.expires))
        && (item.endDate === undefined || (isDate(item.endDate) && item.endDate >= item.date))
        && ['details','time','location','expires'].every(key => item[key] === undefined || typeof item[key] === 'string')
        && (!item.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time))
        && (item.pinned === undefined || typeof item.pinned === 'boolean');
    });
  }

  function parse(source) {
    const json = source.trim().replace(/^window\.NOTICE_BOARD\s*=\s*/, '').replace(/;\s*$/, '');
    const board = JSON.parse(json);
    if (!validBoard(board)) throw new Error('Invalid board or unexpected fields');
    return board;
  }

  function serialize(board) {
    if (!validBoard(board)) throw new Error('Invalid board or unexpected fields');
    return 'window.NOTICE_BOARD = ' + JSON.stringify(board, null, 2).replaceAll('<', '\\u003c') + ';\n';
  }

  function idForNotice(item, notices) {
    if (item.id) return item.id;
    // Public links survive title edits. Keep draft text out of new IDs.
    let id;
    do {
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    } while (notices.some(n => n.id === id));
    return id;
  }

  function expiresEarly({date, endDate, expires}) {
    return Boolean(date && expires && expires < (endDate || date));
  }

  // ISO date strings compare as local calendar days without time-zone conversions.
  const occursOn = (n, day) => n.date <= day && day <= (n.endDate || n.date);
  const multiDay = n => Boolean(n.endDate && n.endDate > n.date);
  const calendarEvent = n => ['Meetings','Events','Community'].includes(n.category);

  const date = iso => new Date(iso + 'T12:00:00');
  const longDate = iso => date(iso).toLocaleDateString('en-US', {month:'long', day:'numeric', year:'numeric'});
  const shortDate = iso => date(iso).toLocaleDateString('en-US', {month:'short', day:'numeric'});
  const range = new Intl.DateTimeFormat('en-US', {month:'long', day:'numeric', year:'numeric'});
  const dateLabel = n => multiDay(n) ? range.formatRange(date(n.date), date(n.endDate)) : longDate(n.date);
  const time = t => new Date('2000-01-01T' + t).toLocaleTimeString('en-US', {hour:'numeric', minute:'2-digit'});
  // Browser time labels can use a narrow no-break space before AM or PM.
  const normalizeSearch = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
  function searchText(n) {
    return normalizeSearch([n.title, n.summary, n.details, n.location, n.category,
      n.date, n.time, longDate(n.date), n.time && time(n.time), shortDate(n.date),
      n.endDate, n.endDate && longDate(n.endDate), n.endDate && shortDate(n.endDate), dateLabel(n)].join(' '));
  }

  // Also match dates inside a span, without indexing every day in advance.
  function dateQuery(query) {
    if (isDate(query)) return n => occursOn(n, query);
    const parts = /^([a-z]+) (\d{1,2})(?:,? (\d{4}))?$/.exec(query);
    if (!parts) return null;
    const months = 'january february march april may june july august september october november december'.split(' ');
    const month = months.findIndex(name => name === parts[1] || name.slice(0,3) === parts[1]);
    if (month < 0) return null;
    const suffix = '-' + pad(month + 1) + '-' + pad(Number(parts[2]));
    return n => {
      const first = Number(parts[3] || n.date.slice(0,4));
      const last = parts[3] ? first : Number((n.endDate || n.date).slice(0,4));
      // The longest interval between leap days is eight years.
      for (let year = first; year <= Math.min(last, first + 8); year++) {
        const day = String(year).padStart(4,'0') + suffix;
        if (isDate(day) && occursOn(n, day)) return true;
      }
      return false;
    };
  }

  function visible(notices, today) {
    return notices.filter(n => !n.expires || n.expires >= today)
      .sort((a,b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }

  function upcoming(notices, now) {
    const today = dateKey(now);
    const time = pad(now.getHours()) + ':' + pad(now.getMinutes());
    return notices.filter(n => calendarEvent(n) && (n.date > today ||
      (multiDay(n) && occursOn(n,today)) || (n.date === today && (!n.time || n.time >= time)))).slice(0,3);
  }

  function shareLink(address, id) {
    const url = new URL(address);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = 'notice-' + id;
    return url.href;
  }
  // iCalendar counts bytes, including the space at the start of a continuation.
  // Iterate over code points so a fold never splits a UTF-8 character.
  function foldCalendarLine(line) {
    let result = '', bytes = 0;
    for (const char of line) {
      const code = char.codePointAt(0);
      const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
      if (bytes + size > 75) {
        result += '\r\n ';
        bytes = 1;
      }
      result += char;
      bytes += size;
    }
    return result;
  }

  function calendarFile(n, now = new Date()) {
    const escape = value => value.replace(/[\\,;]/g, '\\$&')
      .replace(/\r\n?|\n|\u0085|\u2028|\u2029/g, '\\n')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
    const start = n.date.replaceAll('-', '');
    const last = n.endDate || n.date;
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AtlasOffline//Community Noticeboard//EN',
      'BEGIN:VEVENT', 'UID:community-noticeboard-' + n.id,
      'DTSTAMP:' + now.toISOString().replace(/[-:]|\.\d{3}/g, ''),
      n.time ? 'DTSTART:' + start + 'T' + n.time.replace(':', '') + '00' : 'DTSTART;VALUE=DATE:' + start,
    ];
    // Keep local times floating. A single start time carries no assumed duration.
    if (!n.time || last > n.date) {
      // The board includes its last day. iCalendar excludes its end.
      const next = new Date(last);
      next.setUTCDate(next.getUTCDate() + 1);
      // Year 10000 cannot be represented by an eight-digit iCalendar date.
      if (next.getUTCFullYear() < 10000) {
        const end = next.toISOString().slice(0, 10).replaceAll('-', '');
        lines.push(n.time ? 'DTEND:' + end + 'T000000' : 'DTEND;VALUE=DATE:' + end);
      }
    }
    lines.push('SUMMARY:' + escape(n.title));
    if (n.location) lines.push('LOCATION:' + escape(n.location));
    lines.push('DESCRIPTION:' + escape([n.summary, n.details].filter(Boolean).join('\n\n')),
      'END:VEVENT', 'END:VCALENDAR');
    if (lines.some(line => /[\r\n]/.test(line))) throw new Error('Invalid calendar field');
    return lines.map(foldCalendarLine).join('\r\n') + '\r\n';
  }

  return { categories, dateKey, validBoard, parse, serialize, idForNotice, expiresEarly, visible, upcoming, shareLink,
    occursOn, multiDay, dateLabel, dateQuery, calendarEvent, calendarFile,
    date, longDate, shortDate, time, normalizeSearch, searchText };
})();
