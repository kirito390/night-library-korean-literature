/**
 * verify-pages.mjs — Tests the EXACT dist/ artifact for GitHub Pages subpath deployment.
 * Game loop is paused after boot and advanced deterministically via __nightLibrary.stepFrames(n)
 * so logic/layout assertions never depend on SwiftShader raster speed or wall-clock CPU load,
 * while all input events, DOM clicks and modal state transitions remain real browser events.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const DIST = join(ROOT, 'dist');
const SUBPATH = '/night-library-korean-literature';
if (!existsSync(join(DIST, 'index.html')) || !existsSync(join(DIST, '404.html'))) {
  console.error('VERIFY PAGES FAIL: run npm run build && node scripts/prepare-pages-dist.mjs first');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.ico': 'image/x-icon',
};

const server = createServer(async (req, res) => {
  try {
    const rawUrl = (req.url || '/').split('?')[0];
    if (!rawUrl.startsWith(SUBPATH)) { res.writeHead(404, { 'content-type': 'text/plain' }).end('outside subpath'); return; }
    let rel;
    try { rel = decodeURIComponent(rawUrl.slice(SUBPATH.length) || '/'); } catch { rel = '/'; }
    const candidate = resolve(DIST, '.' + rel);
    let filePath = null;
    if (candidate === DIST || candidate.startsWith(DIST + sep)) {
      let st = await stat(candidate).catch(() => null);
      const target = st && st.isDirectory() ? join(candidate, 'index.html') : candidate;
      if (target !== candidate) st = await stat(target).catch(() => null);
      if (st && st.isFile()) filePath = target;
    }
    if (filePath) {
      res.writeHead(200, { 'content-type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream' });
      res.end(await readFile(filePath));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(await readFile(join(DIST, '404.html')));
  } catch (e) {
    res.writeHead(500).end(String(e));
  }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}${SUBPATH}/`;

const CANDIDATES = [
  process.env.CHROMIUM_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/opt/gchrome/opt/google/chrome/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean).filter((p) => existsSync(p));

const useHardware = process.env.USE_HARDWARE_GPU === '1';
const args = useHardware
  ? ['--no-sandbox', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
  : ['--no-sandbox', '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

let browser = null;
for (const exe of [...CANDIDATES, null]) {
  try {
    browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), headless: !useHardware, args });
    console.log('Browser launched:', exe || 'playwright-bundled');
    break;
  } catch {}
}
if (!browser) { server.close(); console.error('VERIFY PAGES FAIL: no browser'); process.exit(1); }

let failures = 0;
const pass = (n, d = '') => console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`);
const fail = (n, d = '') => { failures++; console.error(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };
const assert = (c, n, d = '') => { if (c) pass(n, d); else fail(n, d); };
const overlapArea = (a, b, tol = 2) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > tol && h > tol ? Math.round(w * h) : 0;
};

async function readyPause(page) {
  await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 90000, polling: 200 });
  await page.evaluate(() => window.__nightLibrary?.pauseLoop?.());
}

async function stepN(page, n) {
  await page.evaluate((k) => window.__nightLibrary?.stepFrames?.(k), n);
}

async function touchDragDeterministic(page, x0, y0, x1, y1) {
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
  for (let i = 1; i <= 8; i++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + ((y1 - y0) * i) / 8, id: 1 }] });
  }
  await stepN(page, 36);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await stepN(page, 2);
}

try {
  // ── 1. Desktop routing, fallback, lazy modals, search, TTS, quiz ─────────
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      window.__ttsSpeakCalls = 0;
      try {
        const orig = window.speechSynthesis.speak.bind(window.speechSynthesis);
        window.speechSynthesis.speak = (u) => { window.__ttsSpeakCalls++; return orig(u); };
      } catch {}
    });
    const page = await ctx.newPage();
    const pageErrs = [];
    const asset404 = [];
    page.on('pageerror', (e) => pageErrs.push(String(e).slice(0, 160)));
    page.on('response', (r) => { if (r.status() === 404 && !r.url().includes('/deep/link/test')) asset404.push(r.url()); });

    const r404 = await page.goto(`${BASE}deep/link/test`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.title-screen', { timeout: 60000 });
    await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 60000 });
    const deepBtns = await page.locator('.title-screen button').count();
    assert(r404?.status() === 404 && deepBtns >= 5 && asset404.length === 0, 'Deep 404 fallback renders title with zero asset 404s', `status=${r404?.status()} buttons=${deepBtns} asset404=${asset404.length}`);

    const rBase = await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await readyPause(page);
    await page.waitForSelector('.title-screen', { timeout: 15000 });
    const metaOk = await page.evaluate(() => (document.querySelector('meta[name="description"]')?.content || '').length > 20 && !(document.querySelector('meta[name="viewport"]')?.content || '').includes('user-scalable=no'));
    assert(rBase?.status() === 200 && metaOk, 'Root subpath HTTP 200, meta description & scalable viewport present', `status=${rBase?.status()}`);

    await page.goto(`${BASE}#/some-unknown-route`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);
    const hashOk = await page.evaluate(() => (document.getElementById('root')?.childElementCount || 0) > 0 && !!document.querySelector('.title-screen'));
    assert(hashOk, 'Unknown hash route still renders Home (no white screen)');
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await readyPause(page);

    // Atlas lazy modal + search ranking + Escape in input
    await page.click('[data-testid="title-open-atlas"]');
    await page.waitForSelector('[data-testid="atlas-search-input"]', { timeout: 20000 });
    await page.waitForSelector('[data-testid="atlas-author-list"]', { timeout: 10000 });
    await page.fill('[data-testid="atlas-search-input"]', '춘향전');
    await page.waitForTimeout(200);
    const chunCard = await page.locator('[data-testid="atlas-work-world-chunhyang"]').count();
    const firstAuthor = (await page.locator('[data-testid="atlas-author-list"] .atlas-author-item strong').first().innerText()).trim();
    assert(chunCard >= 1 && firstAuthor !== '许筠', 'Searching 춘향전 surfaces the real Chunhyang card first', `firstAuthor=${firstAuthor} chunCard=${chunCard}`);

    await page.fill('[data-testid="atlas-search-input"]', '热河');
    await page.waitForTimeout(150);
    const yelWorks = await page.locator('.atlas-work-card').count();
    assert(yelWorks >= 1, 'Searching 热河 shows matching work card(s)', `works=${yelWorks}`);

    await page.click('[data-testid="atlas-search-input"]');
    await page.keyboard.press('Escape');
    await stepN(page, 3);
    await page.waitForSelector('[data-testid="atlas-search-input"]', { state: 'detached', timeout: 8000 }).catch(() => {});
    const escRes = await page.evaluate(() => ({ modal: window.__gameProbe()?.modal, state: window.__gameProbe()?.state }));
    assert(escRes.modal === null && escRes.state === 'title', 'Escape while focused in search input closes modal without pausing/starting game', JSON.stringify(escRes));

    // Poetry lazy modal, Seosi codepoint & TTS missing-voice guard
    await page.click('[data-testid="title-open-poetry"]');
    await page.waitForSelector('[data-testid="poetry-sheet"]', { timeout: 20000 });
    await page.click('[data-testid="poetry-poem-item-ydj_20"]');
    await page.waitForTimeout(150);
    const seosiLine = await page.evaluate(() => {
      const p = document.querySelector('[data-testid="poetry-korean-body"] .poem-line');
      return p ? [...p.textContent].map((c) => c.codePointAt(0).toString(16)).join(' ') : '';
    });
    assert(seosiLine.endsWith('c6b0 b7ec b7ec'), 'Seosi line 1 ends with canonical syllables 우러러 (c6b0 b7ec b7ec)', seosiLine.slice(-30));

    const koCount = await page.evaluate(() => speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('ko')).length);
    await page.click('[data-testid="poetry-tts-play"]');
    await page.waitForTimeout(300);
    if (koCount === 0) {
      const ttsGuard = await page.evaluate(() => ({
        notice: document.querySelector('.poem-tts-notice')?.innerText || '',
        speakCalls: window.__ttsSpeakCalls ?? -1,
        playDisabled: document.querySelector('[data-testid="poetry-tts-play"]')?.disabled,
        stopDisabled: document.querySelector('[data-testid="poetry-tts-stop"]')?.disabled,
      }));
      assert(ttsGuard.notice.includes('语音包') && ttsGuard.speakCalls === 0 && ttsGuard.playDisabled === false && ttsGuard.stopDisabled === true, 'Poetry TTS never calls speechSynthesis.speak without Korean voice & shows clear notice', `speakCalls=${ttsGuard.speakCalls} noticeOk=${ttsGuard.notice.includes('语音包')}`);
    } else {
      await page.click('[data-testid="poetry-tts-stop"]').catch(() => {});
      pass('Korean TTS voice present on machine, smoke-clicked play', `koVoices=${koCount}`);
    }
    await page.click('.close-btn');
    await page.waitForSelector('[data-testid="poetry-sheet"]', { state: 'detached', timeout: 8000 });

    // Quiz lazy modal: full 10-question round with listening fallback assertions
    await page.click('[data-testid="title-open-quiz"]');
    await page.waitForSelector('[data-testid="quiz-shell"]', { timeout: 20000 });
    let listeningSeen = 0;
    let listenFallbackOk = true;
    for (let i = 0; i < 10; i++) {
      await page.waitForSelector('[data-testid="quiz-shell"]', { timeout: 10000 });
      const cat = (await page.locator('.quiz-cat-badge').innerText()).trim();
      const playBtns = await page.locator('[data-testid="quiz-tts-play"]').count();
      if (cat === '听力辨义') {
        listeningSeen++;
        if (koCount === 0) {
          const fb = await page.locator('[data-testid="quiz-voice-fallback"]').count();
          if (!(fb >= 1 && playBtns === 0)) listenFallbackOk = false;
        }
      } else if (koCount === 0 && playBtns > 0) {
        listenFallbackOk = false;
      }
      await page.locator('[data-testid="quiz-option-0"]').first().click();
      await page.waitForSelector('[data-testid="quiz-explain"]', { timeout: 8000 });
      await page.locator('[data-testid="quiz-next"]').click();
      await page.waitForTimeout(80);
    }
    await page.waitForSelector('[data-testid="quiz-result"]', { timeout: 10000 });
    assert(listeningSeen >= 2 && listenFallbackOk, 'Full 10-question quiz completed; listening items handle missing Korean voice safely', `listeningSeen=${listeningSeen} guardOk=${listenFallbackOk}`);
    await page.click('.close-btn');
    await page.waitForSelector('[data-testid="quiz-shell"]', { state: 'detached', timeout: 8000 }).catch(() => {});

    // Start game: run transition deterministically, then keyboard W & Escape pause/resume via steps
    await page.click('button:has-text("推门入馆")');
    await page.waitForFunction(() => window.__gameProbe()?.state === 'playing', null, { timeout: 15000 });
    await page.evaluate(() => window.__nightLibrary?.pauseLoop?.());
    await stepN(page, 200); // finish page-turn transition deterministically (tr.t accumulates dt)
    const p0 = await page.evaluate(() => window.__gameProbe());
    await page.keyboard.down('KeyW');
    await stepN(page, 30);
    await page.keyboard.up('KeyW');
    const p1 = await page.evaluate(() => window.__gameProbe());
    assert(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.4, 'Keyboard W moves player deterministically via fixed steps');

    await page.keyboard.press('Escape'); await stepN(page, 3);
    const stPaused = await page.evaluate(() => window.__gameProbe().state);
    await page.keyboard.press('Escape'); await stepN(page, 3);
    const stResumed = await page.evaluate(() => window.__gameProbe().state);
    assert(stPaused === 'paused' && stResumed === 'playing', 'Pause and resume via Escape work deterministically', `${stPaused}/${stResumed}`);
    assert(pageErrs.length === 0, 'Zero uncaught page errors across desktop modal & play checks', pageErrs.join(' | '));
    await ctx.close();
  }

  // ── 2. Mobile portrait & landscape HUD non-overlap and touch drag ─────────
  for (const [w, h] of [[390, 844], [360, 800], [844, 390], [915, 412]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await readyPause(page);
    await page.locator('button:has-text("推门入馆")').first().click();
    await page.waitForFunction(() => window.__gameProbe()?.state === 'playing', null, { timeout: 15000 });
    await page.evaluate(() => window.__nightLibrary?.pauseLoop?.());
    await stepN(page, 200);
    await page.waitForSelector('.hud-sidebar', { timeout: 8000 });

    const layout = await page.evaluate(() => {
      const sels = { loc: '.hud-location-card', meter: '.hud-center-meter', actions: '.hud-actions', sidebar: '.hud-sidebar', cluster: '.action-cluster' };
      const rects = {};
      for (const [k, s] of Object.entries(sels)) {
        const el = document.querySelector(s);
        if (el && getComputedStyle(el).display !== 'none') {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) rects[k] = { x: r.x, y: r.y, w: r.width, h: r.height };
        }
      }
      return { rects, vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth };
    });
    const overlaps = [];
    const keys = Object.keys(layout.rects);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = overlapArea(layout.rects[keys[i]], layout.rects[keys[j]]);
      if (a > 0) overlaps.push(`${keys[i]}x${keys[j]}(${a}px²)`);
    }
    const outOfBounds = Object.entries(layout.rects).filter(([, r]) => r.y < -1 || r.y + r.h > layout.vh + 1 || r.x < -1 || r.x + r.w > layout.vw + 1).map(([k]) => k);
    assert(overlaps.length === 0, `[${w}x${h}] Persistent touch HUD blocks have zero pairwise overlap`, overlaps.join(', ') || `checked ${keys.length} blocks`);
    assert(outOfBounds.length === 0 && layout.scrollW <= layout.vw + 1, `[${w}x${h}] HUD blocks inside viewport & no horizontal overflow`, `out=${outOfBounds.join(',')} scrollW=${layout.scrollW}`);

    const before = await page.evaluate(() => window.__gameProbe());
    await touchDragDeterministic(page, Math.round(w * 0.14), Math.round(h * 0.55), Math.round(w * 0.14), Math.round(h * 0.42));
    const after = await page.evaluate(() => window.__gameProbe());
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    assert(moved > 0.8, `[${w}x${h}] Touch left-half drag moves player deterministically`, `moved=${moved.toFixed(2)}m`);
    await ctx.close();
  }

  // ── 3. Deterministic GLB preload delay + hot-swap in live world ───────────
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 150)));
    await page.route('**/*.glb', async (route) => {
      await new Promise((r) => setTimeout(r, 6000));
      await route.continue();
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await readyPause(page);
    const readyBeforeModels = await page.evaluate(() => window.__MODELS_READY__ !== true);
    assert(readyBeforeModels, 'Game reaches title before delayed GLB downloads complete (non-blocking boot)');

    await page.evaluate(() => window.__nightLibrary.enterWorldNow('chunhyang'));
    await stepN(page, 5);
    await page.waitForTimeout(200);
    const triEarly = await page.evaluate(() => window.__nightLibrary.getRenderStats().triangles);
    const badgeVisible = await page.locator('[data-testid="model-loading-badge"]').count();
    assert(badgeVisible >= 1, 'Loading progress feedback badge is shown while GLBs are downloading');

    if (process.env.SAVE_SHOTS === '1') {
      const outDir = resolve(ROOT, '..', '..', 'audit-artifacts', 'B-local');
      await mkdir(outDir, { recursive: true }).catch(() => {});
      await page.screenshot({ path: join(outDir, 'race-early.png') });
    }

    await page.waitForFunction(() => window.__MODELS_READY__ === true && !document.querySelector('[data-testid="model-loading-badge"]'), null, { timeout: 45000, polling: 200 });
    await stepN(page, 5);
    const triAfter = await page.evaluate(() => window.__nightLibrary.getRenderStats().triangles);
    assert(triAfter > triEarly + 80000, 'Delayed GLBs hot-swap into LIVE chunhyang world without re-entering (triangle jump)', `${triEarly} -> ${triAfter} (+${triAfter - triEarly})`);
    if (process.env.SAVE_SHOTS === '1') {
      const outDir = resolve(ROOT, '..', '..', 'audit-artifacts', 'B-local');
      await page.screenshot({ path: join(outDir, 'race-after-hot-swap.png') });
    }
    assert(errors.length === 0, 'Zero page errors during GLB hot-swap test', errors.join(' | '));
    await ctx.close();
  }
} catch (e) {
  fail('Unhandled exception', String(e?.stack || e).slice(0, 700));
} finally {
  await browser.close();
  server.close();
}

if (failures > 0) {
  console.error(`\nVERIFY PAGES FAILED: ${failures} assertion(s) failed`);
  process.exit(1);
}
console.log('\nVERIFY PAGES PASSED: all subpath, lazy modal, search, TTS, mobile & GLB hot-swap assertions passed');
process.exit(0);
