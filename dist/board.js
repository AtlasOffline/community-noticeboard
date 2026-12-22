(() => {
  'use strict';
  const board = window.NOTICE_BOARD;
  if (!NoticeData.validBoard(board)) return;
  const $ = selector => document.querySelector(selector);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const paths = {
    bookmark:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z',
    mail:'M3 5h18v14H3z M3 6l9 7 9-7',
    search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5',
    prev:'M14 6l-6 6 6 6', next:'M10 6l6 6-6 6', close:'M6 6l12 12M6 18 18 6',
    calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3.5 2',
    location:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    pin:'M15 3l6 6-3 1-5 5v4l-8-8h4l5-5zM9 15l-6 6',
    Roads:'M3 9h18v6H3zM5 15v6m14-6v6M5 9V6m14 3V6M4 14l5-5m1 6 6-6m0 6 5-5',
    Meetings:'M2 9l10-6 10 6zM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18',
    Events:'M3 6h18v15H3zM7 3v5m10-5v5M3 11h18M9 16l2 2 4-4',
    Services:'M14 5a6 6 0 0 0-2 7l-8 7a2 2 0 0 0 3 3l7-8a6 6 0 0 0 7-8l-4 4-3-3 4-4a6 6 0 0 0-4 2z',
    Community:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2m0-16a4 4 0 0 1 0 7m2 3q3 1 2 6',
    print:'M6 8V3h12v5M6 17H2V8h20v9h-4M6 14h12v7H6zM17 11h1',
    link:'M9 15l6-6M11 6l2-2a5 5 0 0 1 7 7l-2 2m-5 5-2 2a5 5 0 1 1-7-7l2-2',
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d', paths[name]);
    svg.append(path);
    return svg;
  }
  document.querySelectorAll('[data-icon]').forEach(node => node.replaceWith(icon(node.dataset.icon)));
  document.querySelectorAll('[data-name]').forEach(node => node.textContent = board.name);
  document.title = board.name + ' · Community notices';

  const categories = ['All notices', ...NoticeData.categories];
  const { dateKey, visible, upcoming, shareLink, date, longDate, shortDate, time, normalizeSearch, searchText } = NoticeData;
  const { occursOn, multiDay, dateLabel, dateQuery, calendarEvent, calendarFile } = NoticeData;
  const searchIndex = new Map(board.notices.map(n => [n.id, searchText(n)]));
  let today = dateKey(new Date());
  let active = visible(board.notices, today);
  let agendaSource = [];
  const storage = 'notices/' + location.pathname.replace(/index\.html$/,'') + '/' + board.name;
  let saved = new Set();
  try { saved = new Set(JSON.parse(localStorage.getItem(storage) || '[]')); } catch {}
  let category = categories[0], day = '', savedOnly = false;
  const first = active.some(n => occursOn(n,today)) ? today : (active.find(n => n.date >= today) || active[0])?.date;
  let month = date((first || today).slice(0,7)+'-01');
  const search = $('#search');
  const phone = matchMedia('(max-width: 720px)');
  const fullHint = search.placeholder;
  const searchHint = () => { search.placeholder = phone.matches ? 'Search notices' : fullHint; };
  phone.addEventListener('change', searchHint);
  searchHint();
  const dialog = $('dialog');
  let toastTimer;
  function say(text) {
    const region = $(dialog.open ? '#dialog-status' : '#toast');
    region.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => region.textContent = '',2400);
  }
  function button(cls,label,action) {
    const b = el('button', cls, label);
    b.onclick = action;
    return b;
  }
  function details(n, compact = false) {
    const block = el('div','meta');
    const crossMonth = multiDay(n) && n.endDate.slice(0,7) !== n.date.slice(0,7);
    const dates = compact ? (crossMonth ? 'Through ' + longDate(n.endDate) : '') : dateLabel(n);
    const clock = n.time && (multiDay(n) ? 'Starts ' : '') + time(n.time);
    for (const [kind, value] of [['calendar',dates],['clock',clock],['location',n.location]]) {
      if (!value) continue;
      const item = el('span',null,value);
      item.prepend(icon(kind));
      block.append(item);
    }
    return block;
  }
  function saveButton(n) {
    const b = button('save',null,() => {
      if (saved.has(n.id)) saved.delete(n.id); else saved.add(n.id);
      try {
        localStorage.setItem(storage,JSON.stringify([...saved]));
        say(saved.has(n.id) ? 'Saved on this device' : 'Removed from saved notices');
      } catch { say('Changes kept for this visit only'); }
      render();
      if (dialog.open) update();
      else ($('#cards [data-id="' + n.id + '"] .save') || $('#saved')).focus({preventScroll:true});
    });
    b.append(icon('bookmark'));
    function update() {
      b.setAttribute('aria-pressed',saved.has(n.id));
      b.title = saved.has(n.id) ? 'Remove from saved' : 'Save notice';
      b.setAttribute('aria-label',b.title+' · '+n.title);
    }
    update();
    return b;
  }
  function card(n) {
    const article = el('article',n.category);
    article.dataset.id = n.id;
    const tile = el('time','tile');
    tile.dateTime = n.date;
    tile.setAttribute('aria-label',dateLabel(n));
    tile.title = dateLabel(n);
    const when = date(n.date);
    const sameMonthRange = multiDay(n) && n.date.slice(0,7) === n.endDate.slice(0,7);
    const days = sameMonthRange ? when.getDate() + '–' + date(n.endDate).getDate() : when.getDate();
    tile.classList.toggle('range', sameMonthRange);
    tile.append(el('span',null,when.toLocaleDateString('en-US',{month:'short'})),
      el('strong',null,days), el('small',null,when.getFullYear()));
    const body = el('div','body');
    const labels = el('div','labels');
    const categoryTag = el('span','tag',n.category);
    categoryTag.prepend(icon(n.category));
    labels.append(categoryTag);
    if (n.pinned) {
      const pin = el('span','pin','Pinned');
      pin.prepend(icon('pin'));
      labels.append(pin);
    }
    const title = el('h2');
    const link = el('a',null,n.title);
    link.href = '#notice-' + n.id;
    title.append(link);
    const summary = el('p',null,n.summary);
    const meta = details(n,true);
    body.append(labels,title,summary);
    if (meta.childElementCount) body.append(meta);
    article.append(tile,body,saveButton(n));
    return article;
  }

  for (const c of categories) {
    $('.filters').append(button('',c,() => { category = c; day = ''; render(); }));
    $('#category').append(el('option',null,c));
  }
  $('#category').onchange = () => {
    category = $('#category').value;
    day = '';
    render();
  };
  function render() {
    $('#all').setAttribute('aria-pressed',!savedOnly);
    $('#saved').setAttribute('aria-pressed',savedOnly);
    const count = active.filter(n => saved.has(n.id)).length;
    $('#saved-count').hidden = !count;
    $('#saved-count').textContent = count;
    for (const b of $('.filters').children) b.setAttribute('aria-pressed',b.textContent === category);
    $('#category').value = category;
    $('#date-label').textContent = day ? longDate(day) : 'Browse by date';
    $('#mobile-calendar').classList.toggle('chosen', !!day);
    const query = normalizeSearch(search.value);
    const byDate = dateQuery(query);
    const base = active.filter(n => (!savedOnly || saved.has(n.id))
      && (category === categories[0] || category === n.category)
      && (byDate ? byDate(n) : searchIndex.get(n.id).includes(query)));
    const list = base.filter(n => !day || occursOn(n,day))
      .sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
    $('.status').hidden = !query && !day && category === categories[0] && !savedOnly;
    $('#match').textContent = list.length + (savedOnly ? ' saved' : '') + (list.length === 1 ? ' notice' : ' notices') + (day ? ' · '+longDate(day) : '');
    $('#reset').textContent = savedOnly && !day && !query && category === categories[0] ? 'View all notices' : 'Clear filters';
    $('#cards').replaceChildren(...list.map(card));
    if (!list.length) {
      const empty = el('div','empty');
      const fresh = savedOnly && !count;
      empty.append(icon(fresh ? 'bookmark':'search'), el('h2',null,fresh ? 'No saved notices yet' : active.length ? 'No matching notices' : 'No current notices'),
        el('p',null,fresh ? 'Use the bookmark on a notice to keep it on this device.' : active.length ? 'Try another search or clear your filters.' : 'Check back for new community updates.'));
      $('#cards').append(empty);
    }
    renderMonth(base);
    agendaSource = base;
    renderAgenda();
  }
  function renderAgenda() {
    const agenda = upcoming(agendaSource, new Date());
    $('.upcoming').hidden = !agenda.length;
    const list = $('#agenda');
    const label = n => n.date < today ? 'Ongoing' : shortDate(n.date);
    if (agenda.length === list.children.length && agenda.every((n,i) =>
      list.children[i].hash === '#notice-' + n.id && list.children[i].firstChild.textContent === label(n))) return;
    const focused = list.contains(document.activeElement) && document.activeElement.hash;
    list.replaceChildren(...agenda.map(n => {
      const link = el('a');
      link.href = '#notice-' + n.id;
      link.append(el('span','small-date',label(n)),el('span',null,n.title));
      return link;
    }));
    if (focused) ([...list.children].find(link => link.hash === focused) || list.firstChild || $('#next')).focus({preventScroll:true});
  }
  function renderMonth(list) {
    $('#month').textContent = month.toLocaleDateString('en-US',{month:'long',year:'numeric'});
    const grid = $('#calendar');
    grid.replaceChildren(...['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => el('span','weekday',d)));
    for (let i=0; i<month.getDay(); i++) grid.append(el('span'));
    for (let d = new Date(month); d.getMonth() === month.getMonth(); d.setDate(d.getDate()+1)) {
      const key = dateKey(d);
      const hits = list.filter(n => occursOn(n,key));
      if (!hits.length) { grid.append(el('span','date',d.getDate())); continue; }
      const b = button('date',d.getDate(),() => {
        day = day === key ? '' : key;
        render();
        if (mobile.matches) {
          $('#mobile-calendar').click();
          $('#mobile-calendar').focus();
        } else $('#calendar [data-day="'+key+'"]').focus({preventScroll:true});
      });
      b.dataset.day = key;
      b.setAttribute('aria-pressed',day === key);
      b.setAttribute('aria-label',longDate(key)+', '+hits.length+(hits.length===1?' notice':' notices'));
      b.title = hits.map(n => n.title).join(' · ');
      grid.append(b);
    }
  }
  function reset(only) {
    savedOnly = only;
    category = categories[0];
    day = search.value = '';
    render();
  }
  $('#all').onclick = () => reset(false);
  $('#reset').onclick = () => {
    const keepSaved = savedOnly && (day || search.value.trim() || category !== categories[0]);
    reset(Boolean(keepSaved));
    (phone.matches ? $('#category') : $('.filters button')).focus({preventScroll:true});
  };
  $('#saved').onclick = () => reset(true);
  search.oninput = () => { day = ''; render(); };
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !dialog.open && !e.target.matches('input,select,textarea') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); search.focus();
    }
  });
  for (const [id,offset] of [['#prev',-1],['#next',1]]) {
    $(id).onclick = () => { month.setMonth(month.getMonth()+offset); day=''; render(); };
  }
  $('#print').onclick = () => window.print();
  const mobile = matchMedia('(max-width: 960px)');
  function positionCalendar() {
    $(mobile.matches ? '#mobile-slot' : '#desktop-slot').append($('#aside'));
    $('#aside').hidden = mobile.matches;
    $('#mobile-calendar').setAttribute('aria-expanded','false');
  }
  $('#mobile-calendar').onclick = () => {
    $('#aside').hidden = !$('#aside').hidden;
    $('#mobile-calendar').setAttribute('aria-expanded',!$('#aside').hidden);
  };
  mobile.addEventListener('change',positionCalendar);

  function openDialog(...parts) {
    $('#toast').textContent = '';
    $('#dialog-status').textContent = '';
    $('#dialog-body').replaceChildren(...parts);
    $('#dialog-body h2').id = 'dialog-title';
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  let opener;
  // Remember a board action separately from a direct link in a new tab.
  document.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#notice-"]');
    if (!link || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    opener = { list: link.closest('#agenda') || $('#cards'), hash: link.hash };
    try {
      history.pushState({ fromBoard: true }, '', link.hash);
    } catch { location.hash = link.hash; return; }
    showLinkedNotice();
  });
  function showLinkedNotice() {
    if (!location.hash.startsWith('#notice-')) { dialog.close(); return; }
    const n = active.find(item => '#notice-'+item.id === location.hash);
    if (!n) {
      openDialog(el('h2', null, 'Notice unavailable'),
        el('p', null, 'This notice may have expired or been removed. Close this window to browse current notices.'));
      return;
    }
    const actions = el('div','actions');
    const share = button('outline','Copy link',async () => {
      const url = shareLink(location.href, n.id);
      try { await navigator.clipboard.writeText(url); share.lastChild.textContent = 'Copied'; }
      catch { window.prompt('Copy this notice link',url); }
    });
    share.prepend(icon('link'));
    if (!document.body.hasAttribute('data-preview')) {
      if (calendarEvent(n)) {
        const add = button('outline calendar-download','Add to calendar',() => {
          const file = new Blob([calendarFile(n)], {type:'text/calendar;charset=utf-8'});
          const link = el('a');
          link.href = URL.createObjectURL(file);
          link.download = n.id + '.ics';
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 30000);
          say('Open the .ics file in your calendar. Changes won’t sync automatically.');
        });
        add.title = 'Download an .ics file in local time';
        add.prepend(icon('calendar'));
        actions.append(add);
      }
      if (location.protocol !== 'file:') actions.append(share);
    }
    const print = button('outline','Print',() => window.print());
    print.prepend(icon('print'));
    actions.append(print, saveButton(n));
    openDialog(el('span','tag '+n.category,n.category),el('h2',null,n.title),
      details(n),el('p',null,n.summary),el('p','more',n.details || ''),actions);
  }
  $('#contact').onclick = () => {
    const link = el('a','outline',board.contact);
    link.prepend(icon('mail'));
    link.href = 'mailto:' + encodeURIComponent(board.contact).replace('%40','@');
    openDialog(el('h2',null,'Contact the board'),el('p',null,'Send a question, correction, or notice for '+board.name+' to the board coordinator.'),link);
  };
  $('#close').onclick = () => dialog.close();
  dialog.addEventListener('click',e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close',() => {
    if (dialog.open) return;
    if (opener) {
      // Saving from the dialog may have replaced the whole list.
      const origin = [...opener.list.querySelectorAll('a')].find(link => link.hash === opener.hash);
      (origin || $('#notices')).focus({preventScroll:true});
      opener = null;
    }
    if (location.hash.startsWith('#notice-')) {
      try {
        if (history.state?.fromBoard) history.back();
        else history.replaceState(null,'',location.href.split('#')[0]);
      }
      catch { location.hash=''; }
    }
  });
  window.addEventListener('hashchange',showLinkedNotice);

  // A modal lives on the browser's top layer and can clip long printouts.
  window.addEventListener('beforeprint', () => {
    if (!dialog.open) return;
    const print = $('#dialog-body').cloneNode(true);
    print.removeAttribute('id');
    print.querySelector('h2').removeAttribute('id');
    print.querySelector('.actions')?.remove();
    $('#print-notice').replaceChildren(el('strong', null, board.name), print);
  });
  window.addEventListener('afterprint', () => $('#print-notice').replaceChildren());

  // Recheck expiry on return to an open tab and on displays left up overnight.
  function refreshDates() {
    const now = dateKey(new Date());
    if (now === today) { renderAgenda(); return; }
    today = now;
    active = visible(board.notices, today);
    if (day && !active.some(n => occursOn(n,day))) day = '';
    render();
    if (dialog.open && location.hash.startsWith('#notice-')) showLinkedNotice();
  }
  window.addEventListener('pageshow', refreshDates);
  document.addEventListener('visibilitychange', refreshDates);
  setInterval(refreshDates, 60000);
  positionCalendar();
  render();
  showLinkedNotice();
})();
