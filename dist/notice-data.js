// A classic script so the editor and the board also work from file://.
const NoticeData = (() => {
  'use strict';
  const categories = ['Meetings', 'Events', 'Services', 'Roads', 'Community'];
  const fields = ['id', 'title', 'category', 'date', 'summary', 'details', 'time', 'location', 'pinned', 'expires'];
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
    // Old bookmarks may outlive a deleted notice with the same title.
    const slug = item.title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'notice-' + item.date;
    let id;
    do {
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      id = slug + '-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    } while (notices.some(n => n.id === id));
    return id;
  }

  const date = iso => new Date(iso + 'T12:00:00');
  const longDate = iso => date(iso).toLocaleDateString('en-US', {month:'long', day:'numeric', year:'numeric'});
  const shortDate = iso => date(iso).toLocaleDateString('en-US', {month:'short', day:'numeric'});
  const time = t => new Date('2000-01-01T' + t).toLocaleTimeString('en-US', {hour:'numeric', minute:'2-digit'});
  // Browser time labels can use a narrow no-break space before AM or PM.
  const normalizeSearch = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
  function searchText(n) {
    return normalizeSearch([n.title, n.summary, n.details, n.location, n.category,
      n.date, n.time, longDate(n.date), n.time && time(n.time), shortDate(n.date)].join(' '));
  }

  function visible(notices, today) {
    return notices.filter(n => !n.expires || n.expires >= today)
      .sort((a,b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  }

  function upcoming(notices, now) {
    const today = dateKey(now);
    const time = pad(now.getHours()) + ':' + pad(now.getMinutes());
    return notices.filter(n => ['Meetings','Events','Community'].includes(n.category)
      && (n.date > today || (n.date === today && (!n.time || n.time >= time)))).slice(0,3);
  }

  function shareLink(address, id) {
    const url = new URL(address);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = 'notice-' + id;
    return url.href;
  }
  return { categories, dateKey, validBoard, parse, serialize, idForNotice, visible, upcoming, shareLink,
    date, longDate, shortDate, time, normalizeSearch, searchText };
})();
