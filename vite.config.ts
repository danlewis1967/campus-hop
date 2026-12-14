import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Content Security Policy: the page may only talk to the services it needs. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data:",
  "frame-src https://accounts.google.com",
  "connect-src 'self' https://api.transitous.org https://api.tfl.gov.uk https://api.postcodes.io https://www.googleapis.com https://accounts.google.com/gsi/ https://gazsafe-sync.pulse-shift.workers.dev",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

function offline(): Plugin {
  return {
    name: 'offline-and-csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="utf-8" />',
      `<meta charset="utf-8" />\n  <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    closeBundle() {
      const root = 'dist';
      const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
      const files = walk(root).filter((f) => !/sw\.js$/.test(f));
      // index.html is kept under './' only: the host redirects /index.html there.
      const kept = files.filter((f) => !f.endsWith('index.html'));
      const hash = createHash('sha256');
      files.forEach((f) => hash.update(readFileSync(f)));
      const list = ['./', ...kept.map((f) => `./${relative(root, f).replace(/\\/g, '/')}`)];
      const sw = join(root, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__FILES__', JSON.stringify(list)));
    },
  };
}

export default defineConfig({ base: './', plugins: [react(), offline()] });
