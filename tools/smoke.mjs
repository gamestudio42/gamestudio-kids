// Browser smoke test: open the studio, start the Nuvem world, play for a moment,
// reload offline, and fail on any page error or third-party request.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright';

const ROOT = resolve('.');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

const server = createServer(async (req, res) => {
  let pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = normalize(join(ROOT, pathname));
  if (file !== ROOT && !file.startsWith(ROOT + '/')) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 820 } });
const errors = [];
const external = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (req) => {
  try {
    const url = new URL(req.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== origin) external.push(req.url());
  } catch { /* ignore malformed urls */ }
});

async function fontReady() {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const family = getComputedStyle(document.body).fontFamily;
    const logo = document.querySelector('.logo');
    const logoWeight = logo ? getComputedStyle(logo).fontWeight : '';
    return {
      family,
      logoWeight,
      latin600: document.fonts.check('600 16px Nunito'),
      latin800: document.fonts.check('800 48px Nunito'),
      text: (logo && logo.textContent || '').replace(/\s+/g, ' ').trim(),
    };
  });
}

try {
  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  const onlineFont = await fontReady();
  if (!onlineFont.family.includes('Nunito')) errors.push('body is not using Nunito: ' + onlineFont.family);
  if (onlineFont.logoWeight !== '800') errors.push('logo weight is ' + onlineFont.logoWeight);
  if (!onlineFont.latin600 || !onlineFont.latin800) errors.push('Nunito 600/800 did not load');
  if (!onlineFont.text.includes('Game Studio')) errors.push('home title did not render');

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
    });
  });

  await page.uncheck('#chk-tour');
  await page.click('[data-world="nuvem"]');
  await page.waitForSelector('#studio:not([hidden])');
  for (const tab of ['#tab-desenhar', '#tab-montar', '#tab-jogar']) {
    await page.click(tab);
    await page.waitForTimeout(300);
  }
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(800);
  await page.keyboard.up('ArrowRight');

  await page.goto(origin + '/privacy.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.privacy-doc > .lang-pt');
  const pt = await page.locator('.privacy-doc > .lang-pt').innerText();
  const enHidden = await page.locator('.privacy-doc > .lang-en').isHidden();
  if (!pt.includes('localStorage') || !pt.includes('talkgamestudio42@gmail.com') || !pt.includes('Game Studio 42') || !pt.includes('IndexedDB')) errors.push('privacy page is missing Portuguese facts');
  if (!enHidden) errors.push('English privacy text is visible before the toggle');
  await page.click('label[for="lang-en"]');
  await page.waitForSelector('.privacy-doc > .lang-en', { state: 'visible' });
  const en = await page.locator('.privacy-doc > .lang-en').innerText();
  const ptHidden = await page.locator('.privacy-doc > .lang-pt').isHidden();
  if (!en.includes('localStorage') || !en.includes('COPPA') || !en.includes('IndexedDB')) errors.push('privacy page is missing English facts');
  if (!ptHidden) errors.push('Portuguese privacy text stays visible in English');

  await page.context().setOffline(true);
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#home:not([hidden])');
  const offlineFont = await fontReady();
  if (!offlineFont.family.includes('Nunito')) errors.push('offline body is not using Nunito: ' + offlineFont.family);
  if (!offlineFont.latin600 || !offlineFont.latin800) errors.push('Nunito did not load offline');
  if (!offlineFont.text.includes('Game Studio')) errors.push('home title did not render offline');
} finally {
  await browser.close();
  await new Promise((ok) => server.close(ok));
}

if (external.length) {
  console.error('✗ third-party requests:\n' + external.join('\n'));
  process.exit(1);
}
if (errors.length) {
  console.error('✗ page errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('✓ smoke test passed');
