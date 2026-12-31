// Writes library/books/INDEX.html: a clickable list of every book on this computer, by shelf.
//   node library/index-books.mjs     run it again after adding files
// The list stays on this computer, because library/books/ is git-ignored.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, 'books');
const ctx = { window: {}, LC: {} };
vm.runInNewContext(fs.readFileSync(path.join(here, '../app/content/books.js'), 'utf8'), ctx);
const names = new Map(ctx.LC.SHELVES.map(s => [s.id, s.name]));
names.set('other', 'Not sorted: notes, slides, cheat sheets and spare copies');

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pdfs = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? pdfs(path.join(d, e.name)) : /\.pdf$/i.test(e.name) ? [path.join(d, e.name)] : [])
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
let total = 0;
const sections = [...names].filter(([id]) => fs.existsSync(path.join(root, id))).map(([id, name]) => {
  const list = pdfs(path.join(root, id)); total += list.length;
  return `<h2>${esc(name)} <small>${list.length}</small></h2>\n<ul>\n` + list.map(f => {
    const rel = path.relative(root, f).split(path.sep);
    return `<li><a href="${rel.map(encodeURIComponent).join('/')}">${esc(rel.slice(1).join(' / ').replace(/\.pdf$/i, ''))}</a></li>`;
  }).join('\n') + '\n</ul>';
});
fs.writeFileSync(path.join(root, 'INDEX.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>My books</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:75ch;margin:2rem auto;padding:0 1rem;color-scheme:light dark}small{color:gray;font-weight:400}li{margin:.2rem 0}</style>
<h1>My books</h1>\n${sections.join('\n')}\n</html>\n`);
console.log(`Listed ${total} files in ${path.join(root, 'INDEX.html')}`);
