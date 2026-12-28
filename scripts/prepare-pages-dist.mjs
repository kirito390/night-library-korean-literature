import { copyFileSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const REPO_BASE = '/night-library-korean-literature/';

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('PREPARE PAGES FAIL: dist/index.html missing — run npm run build first');
  process.exit(1);
}

writeFileSync(join(DIST, '.nojekyll'), '');
copyFileSync(join(DIST, 'index.html'), join(DIST, '404.html'));
const p404 = join(DIST, '404.html');
let html = readFileSync(p404, 'utf8');
if (!html.includes('<base href=')) {
  html = html.replace('<head>', `<head><base href="${REPO_BASE}">`);
}
writeFileSync(p404, html);
console.log('PREPARE PAGES: dist/.nojekyll and dist/404.html (with <base>) ready');
