// Static checks for the studio: every script parses, every JSON file is valid,
// and every file the service worker caches exists. No dependencies.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, normalize, relative, resolve } from 'node:path';

let failed = 0;
const fail = (msg) => { console.error('✗ ' + msg); failed++; };

for (const f of readdirSync('js').filter((f) => f.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', 'js/' + f], { stdio: 'pipe' }); }
  catch (e) { fail(`js/${f} does not parse:\n${e.stderr}`); }
}
for (const f of ['manifest.webmanifest', 'gs42.json']) {
  try { JSON.parse(readFileSync(f, 'utf8')); } catch (e) { fail(`${f} is not valid JSON: ${e.message}`); }
}
const sw = readFileSync('sw.js', 'utf8');
const list = sw.match(/const FILES = \[([\s\S]*?)\]/);
if (!list) fail('sw.js has no FILES list');
else for (const [, f] of list[1].matchAll(/'([^']+)'/g)) if (f !== './' && !existsSync(f)) fail(`sw.js caches ${f}, which does not exist`);
const html = readFileSync('index.html', 'utf8');
for (const page of ['index.html', 'privacy.html']) {
  const pageHtml = readFileSync(page, 'utf8');
  for (const [, f] of pageHtml.matchAll(/(?:src|href)="((?:js|css|icons)\/[^"]+)"/g)) if (!existsSync(f)) fail(`${page} links ${f}, which does not exist`);
}
if (!html.includes('href="privacy.html"')) fail('index.html does not link to privacy.html');
if (/https?:\/\//.test(html) || /["']\/\/[^"']+["']/.test(html)) fail('index.html references an external URL');
const root = resolve('.');
for (const [, raw] of readFileSync('css/style.css', 'utf8').matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/g)) {
  if (/^(?:https?:|data:|\/\/)/.test(raw)) { fail(`css/style.css loads ${raw}`); continue; }
  const file = resolve('css', raw);
  const rel = relative(root, file);
  if (rel.startsWith('..') || normalize(rel) !== rel) fail(`css/style.css points outside the repo: ${raw}`);
  else if (!existsSync(file)) fail(`css/style.css references ${raw}, which does not exist`);
}
for (const f of ['sw.js', ...readdirSync('js').filter((name) => name.endsWith('.js')).map((name) => join('js', name))]) {
  if (/https?:\/\//.test(readFileSync(f, 'utf8'))) fail(`${f} references an external URL`);
}

if (failed) process.exit(1);
console.log('✓ static checks passed');
