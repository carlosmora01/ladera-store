// Revisa el build: la CSP estricta no admite nada en línea. Sale con 1 si `dist/index.html` tiene un
// `<script>` sin `src`, un `<style>`, un atributo `style` o un `data:`, o si algún `.css` o `.js` de
// `dist/assets` tiene `url(data:`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const indexPath = join(distDir, 'index.html');

const findings = [];
if (!existsSync(indexPath)) {
  findings.push('dist/index.html is missing: run the build first');
} else {
  const html = readFileSync(indexPath, 'utf8');
  if (/<script\b(?![^>]*\ssrc\s*=)[^>]*>/i.test(html)) findings.push('index.html: <script> without src');
  if (/<style\b/i.test(html)) findings.push('index.html: <style> element');
  if (/<[a-z][^>]*\sstyle\s*=/i.test(html)) findings.push('index.html: style attribute');
  if (/\bdata:/i.test(html)) findings.push('index.html: data: URL');

  const assetsDir = join(distDir, 'assets');
  const assets = existsSync(assetsDir) ? readdirSync(assetsDir) : [];
  for (const name of assets.filter((file) => ['.css', '.js'].includes(extname(file)))) {
    if (/url\(\s*["']?data:/i.test(readFileSync(join(assetsDir, name), 'utf8'))) {
      findings.push(`assets/${name}: url(data:`);
    }
  }
}

if (findings.length > 0) {
  console.error(`The build has inline content the CSP does not allow:\n- ${findings.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log('check:dist OK: nothing inline in the build.');
}
