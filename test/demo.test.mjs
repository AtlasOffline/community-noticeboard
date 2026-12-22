import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { demoFiles } from '../demo/build.mjs';

test('only the reviewed fictional notices can become a demo', () => {
  assert.throws(() => demoFiles('window.NOTICE_BOARD = {"name":"Another town"};'), /sample/);
  const files = demoFiles();
  assert.deepEqual(Object.keys(files), ['index.html', 'editor.html', '.nojekyll']);
  for (const html of [files['index.html'], files['editor.html']]) {
    assert.match(html, /Alderwick/);
    assert.match(html, /Copyright \(c\) 2026 Atlas Offline/);
    assert.match(html, /connect-src 'none'/);
    assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+stylesheet|__TEMPLATE__/);
    const addresses = new Set(html.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi));
    assert.deepEqual([...addresses], ['clerk@example.org']);
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length >= 3);
    for (const [, source] of scripts) new Script(source);
  }
});

test('the live demo links to the editor and previews a separate copy without publishing', () => {
  const files = demoFiles();
  assert.match(files['index.html'], /href="\.\/editor.html"/);
  assert.match(files['editor.html'], /href="\.\/index.html"/);
  assert.match(files['editor.html'], /sandbox="allow-scripts allow-modals"/);
  assert.match(files['editor.html'], /Nothing is published/);
  assert.match(files['editor.html'], /Include your unsaved notice edits/);
  assert.match(files['editor.html'], /name="endDate"/);
  assert.match(files['editor.html'], /data-preview/);
  assert.match(files['index.html'], /"endDate": "2027-06-04"/);
  assert.match(files['index.html'], /Add to calendar/);
  assert.doesNotMatch(files['index.html'], /<body data-preview>/);
});
