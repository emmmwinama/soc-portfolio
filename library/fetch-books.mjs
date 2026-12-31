// Downloads the free books in the SOC Path reading list from their official sites into library/books/.
//   node library/fetch-books.mjs            fetch anything missing
//   node library/fetch-books.mjs --force    fetch everything again (new editions)
// The list is app/content/books.js: every book with a direct PDF link or chapter links. Only official author or publisher links
// belong there. The PDFs are git-ignored: they are free to read, but most are not ours to republish.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'books');
const force = process.argv.includes('--force');
const ctx = { window: {}, LC: {} };
vm.runInNewContext(fs.readFileSync(path.join(here, '../app/content/books.js'), 'utf8'), ctx);

// A book is one PDF, or a folder of numbered chapters when the publisher shares it that way.
const jobs = ctx.LC.SHELVES.flatMap(s => s.books.flatMap(b => {
  const base = path.join(out, s.id, b[1].replace(/[^\w\s.-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90));
  if (b[7]) return [{ book: b[1], title: b[1], url: b[7], file: base + '.pdf' }];
  return (b[8] || []).map((url, i) => {
    const name = String(i).padStart(2, '0') + ' ' + path.basename(new URL(url).pathname);
    return { book: b[1], title: b[1] + ' / ' + name, url, file: path.join(base, name) };
  });
}));

async function get(job) {
  if (!force && fs.existsSync(job.file)) return 'have';
  // SourceForge serves browsers a waiting page, and gives plain clients the file.
  const agent = job.url.includes('sourceforge.net') ? 'curl/8.0' : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
  const r = await fetch(job.url, { headers: { 'user-agent': agent }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const data = Buffer.from(await r.arrayBuffer());
  if (!data.subarray(0, 1024).includes('%PDF-')) throw new Error('the site did not return a PDF');
  if (!data.subarray(-2048).includes('%%EOF')) throw new Error('incomplete PDF');
  fs.mkdirSync(path.dirname(job.file), { recursive: true });
  fs.writeFileSync(job.file + '.part', data);
  fs.renameSync(job.file + '.part', job.file);
  return (data.length / 1e6).toFixed(1) + ' MB';
}

const queue = jobs.slice(), failed = [];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job; (job = queue.shift());) {
    try { console.log('ok    ' + job.title + ' (' + await get(job) + ')'); }
    catch (e) { failed.push(job); console.log('FAIL  ' + job.title + ': ' + (e.cause?.code || e.message) + '\n      ' + job.url); }
  }
}));
const books = new Set(jobs.map(j => j.book)), short = new Set(failed.map(j => j.book));
console.log(`\n${books.size - short.size} of ${books.size} books complete in ${out}`);
process.exitCode = failed.length ? 1 : 0;
