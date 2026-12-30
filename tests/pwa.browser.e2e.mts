import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import { chromium } from 'playwright';
import sharp from 'sharp';

test('PWA installs its public shell, updates on request, and leaves private responses network-only', { timeout: 95_000 }, async () => {
  const port = await new Promise<number>((resolve, reject) => {
    const socket = createServer().once('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address();
      socket.close(() => address && typeof address === 'object' ? resolve(address.port) : reject(new Error('No test port')));
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', LIFEATLAS_TEST_DATA_ID: randomUUID(), LIFEATLAS_DEMO: '1',
      LIFEATLAS_RUNTIME_MODE: 'personal', LIFEATLAS_MAINTENANCE: '', NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
    stdio: 'ignore',
  });
  try {
    for (let attempt = 0; ; attempt++) {
      if (await fetch(base + '/api/health').then(result => result.ok).catch(() => false)) break;
      assert.ok(attempt < 60 && app.exitCode == null);
      await setTimeout(250);
    }
    const initial = await fetch(base + '/atlas');
    const csp = initial.headers.get('content-security-policy') ?? '';
    const nonce = csp.match(/nonce-([^']+)/)?.[1];
    assert.ok(nonce && csp.includes("'strict-dynamic'") && !csp.includes("'unsafe-eval'"));
    assert.notEqual((await fetch(base + '/atlas')).headers.get('content-security-policy'), csp);
    assert.match(initial.headers.get('cache-control') ?? '', /no-store/);
    assert.equal(initial.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(initial.headers.get('x-frame-options'), 'DENY');
    assert.match(initial.headers.get('permissions-policy') ?? '', /camera=\(\)/);
    assert.equal(initial.headers.has('strict-transport-security'), false);
    const manifest = await (await fetch(base + '/manifest.webmanifest')).json() as {
      name: string; display: string; scope: string; start_url: string; icons: { src: string; sizes: string }[]; shortcuts: unknown[];
    };
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.name, 'LifeAtlas');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.start_url, '/atlas');
    assert.equal(manifest.shortcuts.length, 2);
    for (const icon of manifest.icons) {
      const response = await fetch(base + icon.src);
      assert.ok(response.ok);
      const image = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
      assert.equal(`${image.width}x${image.height}`, icon.sizes);
    }
    const knownChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    const browser = await chromium.launch({ executablePath: process.env.LIFEATLAS_CHROME ?? (existsSync(knownChrome) ? knownChrome : undefined) });
    try {
      const context = await browser.newContext({ reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', event => {
          document.documentElement.dataset.cspFailure = event.violatedDirective;
        });
      });
      await page.goto(base + '/atlas');
      await page.locator('main h1').waitFor();
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      assert.ok(await page.evaluate(() => [...document.scripts].filter(script => !script.src).every(script => script.nonce)));
      assert.equal(await page.locator('html').getAttribute('data-csp-failure'), null);
      const image = await sharp({ create: { width: 24, height: 24, channels: 3, background: '#789477' } }).webp().toBuffer();
      const upload = await page.request.post(base + '/api/media', { headers: { Origin: base }, multipart: {
        file: { name: 'sample.webp', mimeType: 'image/webp', buffer: image },
      } });
      assert.equal(upload.status(), 201);
      const { id } = await upload.json() as { id: string };
      const statuses = await page.evaluate(async media => Promise.all(['/api/atlas', '/api/atlas?export=1', media].map(async path => {
        const response = await fetch(path);
        return [response.status, response.headers.get('cache-control')];
      })), '/api/media/' + id);
      assert.ok(statuses.every(([status, headers]) => status === 200 && String(headers).includes('no-store')));
      const cachePaths = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(
        async name => (await (await caches.open(name)).keys()).map(key => new URL(key.url).pathname),
      ))).flat());
      assert.ok(cachePaths.includes('/pwa/offline.html'));
      assert.ok(cachePaths.every(path => /^\/(pwa\/|_next\/static\/|icon\.svg$)/.test(path)));

      await context.setOffline(true);
      await page.getByRole('status').filter({ hasText: 'Offline ·' }).waitFor();
      assert.equal(await page.evaluate(() => fetch('/api/atlas').then(() => true, () => false)), false);
      await page.reload();
      await page.getByRole('heading', { name: 'LifeAtlas' }).waitFor();
      await page.getByText('Atlas sedang offline.', { exact: false }).waitFor();
      assert.equal(await page.locator('.workspace-main').count(), 0);
      await context.setOffline(false);
      await page.getByRole('link', { name: /Coba lagi/ }).click();
      await page.locator('main h1').waitFor();
      await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js?phase9-update-fixture', { scope: '/', updateViaCache: 'none' }); });
      const update = page.getByRole('button', { name: 'Pembaruan tersedia · Muat ulang' });
      await update.waitFor();
      await update.click();
      await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('?phase9-update-fixture'));
      const removed = await page.request.delete(base + '/api/media/' + id, { headers: { Origin: base } });
      assert.ok(removed.ok());
    } finally { await browser.close(); }
  } finally { app.kill(); }
});
