import { hash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const read = file => readFileSync(join(import.meta.dirname, '..', file), 'utf8').replaceAll('\r\n', '\n');
const svg = file => 'data:image/svg+xml;base64,' + Buffer.from(read('dist/' + file)).toString('base64');
const script = source => '<script>\n' + source + '\n</script>';

// The public demo must never silently include an operator's local notices.
const fixture = '042c270677936f105d148e51a28c4d7d71508add46358c9a4d6ac73f998521dc';
export function demoFiles(sample = read('dist/notices.js')) {
  if (hash('sha256', sample) !== fixture) throw Error('The reviewed Alderwick sample is required.');
  const mark = svg('mark.svg');
  const helpers = script(read('dist/notice-data.js'));
  const license = '<!--\n' + read('LICENSE') + '\n-->';
  const styling = '<style>' + read('demo/demo.css') + '</style>';
  const sheet = read('dist/board.css').replaceAll('./harbor.svg', svg('harbor.svg'));
  const data = script(sample);
  const board = read('dist/index.html')
    .replace('<title>Community notices</title>', '<title>Alderwick · Fictional town demo</title>' + license)
    .replaceAll('./mark.svg', mark)
    .replace('<link rel="stylesheet" href="./board.css">', () => '<style>' + sheet + '</style>' + styling)
    .replace(/  <script defer[\s\S]*?<\/head>/, '</head>')
    .replace('</body>', () => helpers + data + script(read('dist/board.js')) + '</body>');
  const bar = '<div class="sample-bar"><div class="wrap"><span>Fictional town demo</span>' +
    '<a href="./editor.html">Try the editor <span aria-hidden="true">→</span></a></div></div>';
  const index = board.replace('<header>', bar + '\n  <header>');
  // Use the same renderer inside an isolated preview. User text only enters
  // through NoticeData.serialize, which escapes HTML-sensitive characters.
  const preview = board.replace(data, '<script>__BOARD__</script>')
    .replace('if (location.protocol !== \'file:\') actions.append(share);', '')
    .replace('href="./index.html"', 'href="#notices"');
  const previewCode = read('demo/preview.js').replace("'__TEMPLATE__'", () =>
    JSON.stringify(preview).replaceAll('<', '\\u003c'));
  const editor = read('editor.html')
    .replace('</head>', license + '<link rel="icon" href="' + mark + '">' + styling + '</head>')
    .replace('Community Noticeboard · Offline', 'Alderwick · Editor demo')
    .replace('<button class="secondary" id="open">Open notices.js</button>',
      '<button id="open" hidden>Open notices.js</button><button class="secondary" id="preview">Preview board</button>')
    .replace(/<p>New community\?[\s\S]*?<\/p>/,
      '<p><a href="./index.html">← Sample board</a> &nbsp; Edit a fictional notice and choose <strong>Preview board</strong>. Changes stay in this tab. Nothing is published.</p>')
    .replace("status('Loaded the local dist/notices.js file.');", "status('');")
    .replace("status('Download requested. Check your downloads and replace the old notices.js manually.' + warning);",
      "status('A copy was downloaded to your device. The sample board is unchanged.' + warning);")
    .replace('<script src="./dist/notice-data.js"></script>', () => helpers)
    .replace('<script src="./dist/notices.js"></script>', () => data)
    .replace('</body>', () => '<dialog id="preview-window" aria-label="Local preview"><div class="row"><strong>Preview · Only you can see these edits</strong><button id="back">Back to editor</button></div><iframe sandbox="allow-scripts allow-modals" title="Preview of your board"></iframe></dialog>' + script(previewCode) + '</body>');
  if (!editor.includes('id="preview"') || /(?:src|href)="\.\/dist\//.test(editor) ||
      board.includes('<script defer') || !preview.includes('__BOARD__')) throw Error('Check demo templates');
  return { 'index.html': index, 'editor.html': editor, '.nojekyll': '' };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const files = demoFiles();
  const folder = join(import.meta.dirname, '..', 'local', 'demo');
  mkdirSync(folder, { recursive: true });
  for (const [file, html] of Object.entries(files)) writeFileSync(join(folder, file), html);
  console.log('Built the Alderwick demo in local/demo.');
}
