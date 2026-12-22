(() => {
  const template = '__TEMPLATE__';
  const dialog = byId('preview-window');
  const frame = dialog.querySelector('iframe');
  byId('preview').onclick = () => {
    const board = { name: byId('name').value.trim(), contact: byId('contact').value.trim(), notices: [...notices] };
    if (draft) {
      const item = readNotice();
      if (!item) return;
      board.notices[current < 0 ? notices.length : current] = item;
    }
    if (!NoticeData.validBoard(board)) {
      byId('settings').open = true;
      status('Check your community name and email before previewing.', { error: true });
      return;
    }
    frame.srcdoc = template.replace('__BOARD__', () => NoticeData.serialize(board));
    dialog.showModal();
  };
  byId('back').onclick = () => dialog.close();
  dialog.onclose = () => frame.removeAttribute('srcdoc');
})();
