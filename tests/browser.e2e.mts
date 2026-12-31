import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { type Entry } from '../lib/model.ts';
import { demoSeed } from '../lib/demo-seed.ts';
import { normalizeSeed } from '../lib/seed.ts';
import { nepalData, nepalId } from '../lib/catalog-update.ts';

const knownChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const executablePath = process.env.LIFEATLAS_CHROME ?? (existsSync(knownChrome) ? knownChrome : undefined);

function requestStatus(url: string, headers: Record<string, string>): Promise<number | undefined> {
  return new Promise((resolveStatus, reject) => {
    request(url, { headers }, response => { response.resume(); resolveStatus(response.statusCode); }).once('error', reject).end();
  });
}

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') { server.close(); reject(new Error('Port unavailable')); return; }
      server.close(() => resolvePort(address.port));
    });
  });
}

test('advanced planner records tasks, habits, learning, career, finance and memories in an isolated atlas', { timeout: 115_000 }, async () => {
  const id = randomUUID();
  const restoreId = randomUUID();
  const start = async (testId: string) => {
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const processHandle = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', LIFEATLAS_TEST_DATA_ID: testId, LIFEATLAS_DEMO: '1',
        NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', NEXT_PUBLIC_MAP_STYLE_URL: '' }, stdio: 'ignore',
    });
    try {
      for (let attempt = 0; ; attempt++) {
        if (await fetch(base).then(response => response.ok).catch(() => false)) break;
        assert.ok(attempt < 55 && processHandle.exitCode == null);
        await setTimeout(240);
      }
      return { base, processHandle };
    } catch (error) {
      processHandle.kill();
      throw error;
    }
  };
  const original = await start(id);
  const { base } = original;
  try {
    const browser = await chromium.launch({ executablePath });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      const route = base + '/api/atlas';
      const snapshot = async () => await (await page.request.get(route)).json() as { entries: Entry[]; today: string };
      const { today, entries } = await snapshot();
      const fixtureGoal = entries.find(entry => entry.id === 'demo-goal')!;
      const goalSave = await page.request.put(route, { headers: { Origin: base }, data: { ...fixtureGoal, data: { ...fixtureGoal.data, target_year: Number(today.slice(0, 4)) + 1 } } });
      assert.ok(goalSave.ok());
      await page.goto(base + '/atlas');
      const dashboard = page.getByRole('region', { name: 'Perencana Hidup' });
      await dashboard.getByRole('button', { name: /Fokus hari ini/ }).click();
      const tabs = page.getByRole('navigation', { name: 'Perencana Hidup' });
      const tool = (name: string) => tabs.getByRole('button', { name, exact: true }).click();
      const dialog = page.getByRole('dialog');
      const save = async () => {
        await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
      };
      const newTask = () => page.getByRole('button', { name: 'Tambah tugas' }).click();
      await newTask();
      await dialog.getByLabel('Judul').fill('Fixture milestone');
      await dialog.getByLabel('Kategori').selectOption('milestone');
      await dialog.getByLabel('Prioritas').selectOption('high');
      await dialog.getByLabel('Entri terkait').selectOption('demo-goal');
      await save();
      await newTask();
      await dialog.getByLabel('Judul').fill('Fixture subtask');
      await dialog.getByLabel('Entri terkait').selectOption('demo-goal');
      await dialog.getByLabel('Tugas induk').selectOption({ label: 'Fixture milestone · Susun album arsitektur' });
      await save();
      const task = page.getByRole('checkbox', { name: 'Fixture subtask' });
      await task.focus();
      await page.keyboard.press('Space');
      await page.getByText('1 / 1 · 100%', { exact: true }).waitFor();
      assert.equal(await task.isChecked(), true);
      await page.getByRole('button', { name: 'Kalender', exact: true }).click();
      await page.locator('.planner-calendar summary').waitFor();
      await tool('Rincian target');
      await page.getByLabel('Entri terkait', { exact: true }).selectOption('demo-goal');
      await page.getByText('1 / 1 · 100%', { exact: true }).waitFor();
      await page.route(route, request => request.request().method() === 'PUT' ? request.abort() : request.continue());
      await newTask();
      await dialog.getByLabel('Judul').fill('Fixture offline');
      await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();
      await dialog.getByRole('alert').waitFor();
      const cancel = dialog.getByRole('button', { name: 'Batal', exact: true });
      page.once('dialog', prompt => void prompt.dismiss());
      await cancel.click();
      assert.equal(await dialog.getByLabel('Judul').inputValue(), 'Fixture offline');
      page.once('dialog', prompt => void prompt.accept());
      await cancel.click();
      await dialog.waitFor({ state: 'hidden' });
      await page.unroute(route);
      await tool('Kebiasaan');
      await page.getByRole('button', { name: 'Tambah kebiasaan' }).click();
      await dialog.getByLabel('Judul').fill('Fixture habit');
      await save();
      const todayButton = page.getByRole('button', { name: today, exact: true });
      await todayButton.click();
      await todayButton.locator('xpath=self::*[@aria-pressed="true"]').waitFor();
      await tool('Belajar');
      await page.getByRole('button', { name: 'Catat sesi belajar' }).click();
      await dialog.getByLabel('Judul').fill('Fixture study');
      await dialog.getByLabel('Menit').fill('45');
      await dialog.locator('select[name="skill"]').selectOption('demo-skill');
      await save();
      await page.getByText('Fixture study', { exact: true }).waitFor();
      await tool('Peta karier');
      await page.getByRole('button', { name: 'Jalur yang direncanakan' }).click();
      await dialog.getByLabel('Jalur yang direncanakan').fill('Fixture pathway');
      await dialog.locator('input[value="demo-skill"]').check();
      await save();
      await newTask();
      await dialog.getByLabel('Judul').fill('Fixture portfolio');
      await dialog.getByLabel('Kategori').selectOption('portfolio');
      await save();
      await page.getByRole('checkbox', { name: 'Fixture portfolio' }).waitFor();
      await tool('Rencana keuangan');
      await page.locator('.planner-panel').filter({ has: page.getByRole('heading', { name: 'Target tabungan' }) }).getByLabel('Entri terkait').selectOption('demo-wishlist');
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await dialog.getByLabel('Target biaya (IDR)').fill('0');
      await save();
      await page.getByText('100%', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await dialog.getByLabel('Target biaya (IDR)').fill('300');
      await dialog.getByLabel('Target selesai').fill(today);
      await save();
      await page.getByRole('button', { name: 'Simulasikan dari Rp0' }).click();
      assert.match(await page.getByText('Simulasi per bulan', { exact: true }).locator('..').locator('dd').innerText(), /300/);
      await page.getByRole('button', { name: 'Catat setoran' }).click();
      await dialog.getByLabel('Target biaya (IDR)').fill('100');
      await dialog.getByRole('button', { name: 'Alokasi tabungan' }).click();
      await dialog.getByLabel('Entri terkait').selectOption('demo-wishlist');
      await dialog.getByLabel('Target biaya (IDR)').last().fill('101');
      await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();
      await dialog.getByRole('alert').filter({ hasText: 'Jumlah alokasi' }).waitFor();
      await dialog.getByLabel('Target biaya (IDR)').last().fill('70');
      await save();
      await tool('Kalender kehidupan');
      await page.getByText('Selisih tahun target 1', { exact: false }).waitFor();
      await page.getByRole('button', { name: 'Jadwalkan ulang', exact: true }).first().click();
      await dialog.getByLabel('Tahun target').waitFor();
      await dialog.getByRole('button', { name: 'Batal', exact: true }).click();
      await page.getByRole('button', { name: 'Pengaturan perencana' }).click();
      await dialog.getByLabel('Horizon usia perencanaan').fill('80');
      await save();
      await tool('Refleksi');
      await page.locator('.planner-panel').filter({ has: page.getByRole('heading', { name: 'Refleksi', exact: true }) })
        .getByRole('button', { name: 'Refleksi', exact: true }).click();
      await dialog.getByLabel('Tuliskan hal yang ingin diingat dan langkah berikutnya.').fill('Fixture reflection');
      await save();
      await page.getByRole('heading', { name: 'Analitik pribadi' }).waitFor();
      await tool('Kenangan dan relasi');
      await page.getByRole('button', { name: 'Tambah kapsul' }).click();
      await dialog.getByLabel('Judul').fill('Fixture capsule');
      await dialog.getByLabel('Tampilkan isi mulai').fill('2090-01-01');
      await dialog.getByLabel('Catatan').fill('Fixture locked body');
      await dialog.getByLabel('Entri terkait').selectOption('demo-goal');
      await save();
      await page.getByText('Fixture capsule', { exact: true }).waitFor();
      assert.equal(await page.getByText('Fixture locked body').count(), 0);
      await page.locator('.planner-panel').filter({ has: page.getByRole('heading', { name: 'Relasi impian' }) })
        .getByLabel('Entri terkait').selectOption('demo-goal');
      await page.locator('.planner-connections').getByText('Fixture capsule', { exact: false }).waitFor();
      assert.ok(await page.locator('.planner-activity li').count() >= 8);
      await tool('Rincian target');
      await page.reload();
      const subtask = page.getByRole('checkbox', { name: 'Fixture subtask' });
      await subtask.waitFor();
      assert.equal(await subtask.isChecked(), true);
      page.once('dialog', confirmation => confirmation.accept());
      await page.locator('.planner-records > li').filter({ has: subtask }).getByRole('button', { name: 'Hapus', exact: true }).click();
      await subtask.waitFor({ state: 'hidden' });
      const exported = await (await page.request.get(route + '?export=1')).json() as { entries: Entry[] };
      const settings = exported.entries.find(entry => entry.kind === 'settings')!;
      const planner = settings.data.planner!;
      assert.equal(planner.tasks.some(item => item.title === 'Fixture offline'), false);
      assert.equal(planner.tasks.some(item => item.title === 'Fixture subtask'), false);
      assert.equal(planner.deposits[0].allocations[0].amount, 70);
      assert.equal(planner.memories[0].notes, 'Fixture locked body');
      assert.ok(planner.activity.every(row => Object.keys(row).sort().join(',') === 'action,date,id,kind'));
      const restoreDir = resolve('.lifeatlas', 'qa', restoreId);
      mkdirSync(restoreDir, { recursive: true });
      const legacy = { id: 'legacy-note', kind: 'journal', data: { title: 'Legacy', status: 'unconfirmed' } };
      writeFileSync(resolve(restoreDir, 'atlas.json'), JSON.stringify({ ...exported, entries: [...exported.entries, legacy] }));
      assert.match(execFileSync(process.execPath, ['scripts/cloud-import.mts', '--source', restoreDir], { encoding: 'utf8' }), /Offline dry run/);
      const restored = await start(restoreId);
      try {
        const payload = await (await fetch(restored.base + '/api/atlas')).json() as { entries: Entry[] };
        assert.deepEqual(payload.entries.find(entry => entry.kind === 'settings')?.data.planner, planner);
        const note = payload.entries.find(entry => entry.id === legacy.id)!;
        assert.deepEqual(note.related, []);
        assert.ok(note.updatedAt);
        const headers = { Origin: restored.base };
        const url = restored.base + '/api/atlas';
        const saved = await page.request.put(url, { headers, data: { ...note, data: { ...note.data, title: 'Updated' } } });
        assert.ok(saved.ok());
        const revision = (await saved.json()).updatedAt;
        assert.notEqual(revision, note.updatedAt);
        assert.equal((await page.request.put(url, { headers, data: note })).status(), 409);
        assert.equal((await page.request.delete(url, { headers, data: { id: note.id, updatedAt: note.updatedAt } })).status(), 409);
        assert.ok((await page.request.delete(url, { headers, data: { id: note.id, updatedAt: revision } })).ok());
      } finally { restored.processHandle.kill(); }
      for (const [language, theme, heading] of [['en', 'light', 'Life Planner'], ['zh', 'dark', '人生规划']] as const) {
        const current = (await snapshot()).entries.find(entry => entry.kind === 'settings')!;
        assert.ok((await page.request.put(route, { headers: { Origin: base }, data: { ...current, data: { ...current.data, language, theme } } })).ok());
        await page.reload();
        await page.getByRole('heading', { name: heading, exact: true }).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
        assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduced');
      }
      for (const width of [320, 360, 390, 430, 768, 1024, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 950 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Planner overflow at ${width}px`);
      }
      const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      await touch.goto(base + '/atlas?view=planner');
      await touch.getByRole('button', { name: '习惯', exact: true }).tap();
      await touch.getByText('Fixture habit', { exact: true }).waitFor({ state: 'attached' });
    } finally { await browser.close(); }
  } finally { original.processHandle.kill(); }
});

test('World Explorer keeps map context and saves, edits and deletes a private travel route', { timeout: 100_000 }, async () => {
  const base = `http://127.0.0.1:${await freePort()}`;
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', new URL(base).port],
    { env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', LIFEATLAS_TEST_DATA_ID: randomUUID(), LIFEATLAS_DEMO: '1',
      NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', NEXT_PUBLIC_MAP_STYLE_URL: '' }, stdio: 'ignore' });
  try {
    for (let attempt = 0; ; attempt++) {
      if (await fetch(base).then(response => response.ok).catch(() => false)) break;
      assert.ok(attempt < 55 && server.exitCode == null);
      await setTimeout(240);
    }
    const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      for (const [id, title, longitude] of [['qa-route-east', 'QA Explorer East', 179], ['qa-route-west', 'QA Explorer West', -168]] as const) {
        const response = await page.request.put(base + '/api/atlas', { headers: { Origin: base }, data: {
          id, kind: 'international', related: [],
          data: { title, status: 'planned', country_code: 'JP', latitude: 35, longitude, priority: 'high', target_age: 42,
            visit_status: 'visited', coordinate_source: 'https://example.com/fixture' },
        } });
        assert.ok(response.ok());
      }
      await page.goto(base + '/atlas?view=explorer');
      const explorer = page.locator('.map-explorer[data-map-status="ready"]');
      const search = page.getByRole('searchbox', { name: 'Cari' });
      await search.fill('QA Explorer East');
      await explorer.getByRole('button', { name: 'Jelajahi destinasi acak' }).click();
      await explorer.locator('.map-preview').getByRole('heading', { name: 'QA Explorer East' }).waitFor();
      assert.equal(await explorer.getAttribute('data-map-country'), 'JP');
      await page.getByRole('button', { name: 'Globe 3D', exact: true }).click();
      assert.equal(await explorer.getAttribute('data-projection'), 'globe');
      assert.equal(await search.inputValue(), 'QA Explorer East');
      await explorer.locator('.map-marker[data-place-id="qa-route-east"][data-selected="true"]').click();
      await explorer.locator('.map-preview').getByRole('heading', { name: 'QA Explorer East' }).waitFor();
      const favorite = explorer.locator('.map-preview button[aria-pressed]');
      await favorite.click();
      await favorite.locator('xpath=self::*[@aria-pressed="true"]').waitFor();
      const filters = page.locator('.destination-filter-toggle');
      if (await filters.isVisible()) await filters.click();
      await page.getByLabel('Prioritas', { exact: true }).selectOption('high');
      await page.getByLabel('Target usia', { exact: true }).selectOption('42');
      await page.getByLabel('Status kunjungan', { exact: true }).selectOption('visited');
      assert.equal(await explorer.locator('.map-directory button[data-place-id]').count(), 1);
      assert.equal(await explorer.getByRole('button', { name: 'Rotasi otomatis' }).isDisabled(), true);
      await search.fill('no destination matches this fixture');
      assert.equal(await explorer.getByRole('button', { name: 'Jelajahi destinasi acak' }).isDisabled(), true);
      await search.fill('');
      await page.getByRole('button', { name: 'Buat rencana perjalanan' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Nama perjalanan').fill('QA Pacific route');
      await dialog.getByLabel('Tahun target').fill('2032');
      const adding = dialog.getByLabel('Destinasi singgah');
      for (const id of ['qa-route-east', 'qa-route-west']) {
        await adding.selectOption(id);
        await dialog.getByRole('button', { name: 'Tambah persinggahan' }).click();
      }
      await dialog.getByRole('button', { name: 'Naikkan urutan' }).last().click();
      await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      await explorer.locator('xpath=self::*[@data-map-route="2"]').waitFor();
      const route = page.locator('.travel-routes');
      await page.reload();
      const chooser = route.getByRole('combobox', { name: 'Rencana perjalanan', exact: true });
      await chooser.selectOption({ label: 'QA Pacific route' });
      assert.deepEqual(await route.locator('.route-summary li').allTextContents(), ['QA Explorer West', 'QA Explorer East']);
      await route.getByRole('button', { name: 'Edit', exact: true }).click();
      await dialog.getByRole('button', { name: 'Naikkan urutan' }).last().click();
      page.once('dialog', prompt => void prompt.dismiss());
      await page.keyboard.press('Escape');
      assert.ok(await dialog.isVisible());
      await dialog.getByRole('button', { name: 'Naikkan urutan' }).last().click();
      const routeSave = dialog.getByRole('button', { name: 'Simpan', exact: true });
      for (const [width, height] of [[320, 480], [568, 320], [360, 520]]) {
        await page.setViewportSize({ width, height });
        await dialog.getByLabel('Nama perjalanan').fill('QA Updated route');
        for (const bottom of [true, false]) {
          await dialog.locator('.editor-form').evaluate((form, end) => { form.scrollTop = end ? form.scrollHeight : 0; }, bottom);
          await page.waitForFunction(({ width, height }) => {
            const button = document.querySelector('.route-dialog button[type="submit"]');
            if (!button || innerWidth !== width || innerHeight !== height) return false;
            const rect = button.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= height && rect.left >= 0 && rect.right <= width &&
              button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          }, { width, height }, { timeout: 2500 });
        }
      }
      await routeSave.click();
      await dialog.waitFor({ state: 'hidden' });
      await page.setViewportSize({ width: 1440, height: 950 });
      await chooser.getByRole('option', { name: 'QA Updated route' }).waitFor({ state: 'attached' });
      page.once('dialog', confirmation => confirmation.accept());
      await route.getByRole('button', { name: 'Hapus', exact: true }).click();
      await chooser.getByRole('option', { name: 'QA Updated route' }).waitFor({ state: 'detached' });
      const result = await (await page.request.get(base + '/api/atlas')).json() as { entries: Entry[] };
      assert.deepEqual(result.entries.find(item => item.kind === 'settings')?.data.travel_routes, []);
      for (const [language, theme, label] of [['en', 'light', '3D globe'], ['zh', 'dark', '三维地球']] as const) {
        const snapshot = await (await page.request.get(base + '/api/atlas')).json() as { entries: Entry[] };
        const settings = snapshot.entries.find(item => item.kind === 'settings')!;
        const changed = await page.request.put(base + '/api/atlas', { headers: { Origin: base },
          data: { ...settings, data: { ...settings.data, language, theme } } });
        assert.ok(changed.ok());
        await page.goto(base + '/atlas?view=explorer');
        await page.getByRole('button', { name: label, exact: true }).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
      }
      await page.getByRole('link', { name: '设置', exact: true }).click();
      await page.getByRole('combobox', { name: '动态效果' }).selectOption('reduced');
      await page.waitForFunction(async () => {
        const atlas = await (await fetch('/api/atlas')).json();
        return atlas.entries.find((entry: Entry) => entry.id === 'settings')?.data.motion_preference === 'reduced';
      });
      await page.getByRole('combobox', { name: '地球画质' }).selectOption('performance');
      await page.waitForFunction(async () => {
        const atlas = await (await fetch('/api/atlas')).json();
        return atlas.entries.find((entry: Entry) => entry.id === 'settings')?.data.globe_quality === 'performance';
      });
      await page.reload();
      assert.equal(await page.getByRole('combobox', { name: '地球画质' }).inputValue(), 'performance');
      assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduced');
    } finally { await browser.close(); }
  } finally { server.kill(); }
});

test('private atlas on desktop and mobile supports editing, upload, theme, export and reduced motion', { timeout: 100_000 }, async () => {
  const id = randomUUID();
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const mediaDir = resolve('.lifeatlas', 'qa', id, 'destination-catalog');
  const mediaFile = 'a'.repeat(24) + '.webp';
  mkdirSync(mediaDir, { recursive: true });
  const { path: sourcePath, ...reference } = nepalData.reference_images[0];
  copyFileSync(resolve('public', '.' + sourcePath), resolve(mediaDir, mediaFile));
  copyFileSync(resolve(mediaDir, mediaFile), resolve(mediaDir, mediaFile.replace('.webp', '-thumb.webp')));
  writeFileSync(resolve(mediaDir, 'manifest.json'), JSON.stringify({
    'qa-pinned-place': { title: 'QA pinned place', images: [{ ...reference, file: mediaFile, description: reference.alt }] },
  }));
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)],
    { env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', LIFEATLAS_TEST_DATA_ID: id, LIFEATLAS_DEMO: '1',
      NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', NEXT_PUBLIC_MAP_STYLE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLog = '';
  server.stdout.on('data', chunk => { serverLog += chunk; });
  server.stderr.on('data', chunk => { serverLog += chunk; });
  try {
    for (let attempt = 0; ; attempt++) {
      const ok = await fetch(base).then(response => response.ok).catch(() => false);
      if (ok) break;
      assert.ok(attempt < 60 && server.exitCode == null, serverLog);
      await setTimeout(250);
    }
    const browser = await chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
    try {
      const out = resolve('.lifeatlas', 'qa', id, 'screenshots');
      mkdirSync(out, { recursive: true });
      const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', acceptDownloads: true });
      const page = await desktop.newPage();
      const failure: string[] = [];
      page.on('pageerror', error => failure.push(error.message));
      page.on('console', message => { if (message.type() === 'error' && !message.text().includes('404')) failure.push(message.text()); });
      const seedResponse = await fetch(`${base}/api/atlas`);
      assert.ok(seedResponse.ok, `The isolated local fixture returned HTTP ${seedResponse.status}.`);
      const seed = await seedResponse.json() as { entries: Entry[]; today: string };
      assert.equal(seed.entries.length, normalizeSeed(demoSeed).length);
      assert.equal(seed.entries.filter(item => item.id === nepalId).length, 1);
      assert.match(seedResponse.headers.get('cache-control') ?? '', /no-store/);
      const howManyPrivate = seed.entries.filter(entry => entry.kind === 'profile');
      const home = await fetch(base).then(response => response.text());
      assert.ok(howManyPrivate.length === 1 && !home.includes(howManyPrivate[0].data.birth_date!));
      assert.equal(await requestStatus(`${base}/api/atlas`, { Host: 'outside.example' }), 403);
      assert.equal((await fetch(`${base}/api/atlas`, { method: 'PUT', headers: { Origin: 'https://outside.example' } })).status, 403);
      assert.equal((await fetch(`${base}/s/11111111-1111-4111-8111-111111111111`)).status, 404);

      await page.goto(base);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await page.locator('.landing-hero img').evaluate((image: HTMLImageElement) => image.decode());
      await page.screenshot({ path: resolve(out, 'landing-desktop.png') });
      await page.getByRole('button', { name: 'Foto berikutnya' }).click();
      await page.getByText('Annapurna · Pokhara, Nepal').waitFor();
      await page.locator('.landscape-credit').getByText('Jmhullot').waitFor();
      await page.getByRole('button', { name: 'Foto sebelumnya' }).click();
      await page.getByText('Gunung Bromo · Jawa Timur, Indonesia').waitFor();
      const publicAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      assert.deepEqual(publicAudit.violations.map(item => item.id), []);
      await page.getByRole('link', { name: 'Buka LifeAtlas' }).click();
      await page.getByRole('heading', { name: 'Koleksi' }).waitFor();
      await page.getByRole('heading', { name: 'Nepal', exact: true }).waitFor();
      await page.getByRole('heading', { name: 'Statistik perjalanan' }).waitFor();
      assert.ok(await page.locator('.dashboard-hero').evaluate(node =>
        matchMedia('(prefers-reduced-motion: reduce)').matches && Number.parseFloat(getComputedStyle(node).animationDuration) <= 0.01));
      await page.locator('.summary-section .privacy-badge').filter({ hasText: 'Demo · Lokal' }).waitFor();
      await page.mouse.move(0, 0);
      await page.screenshot({ path: resolve(out, 'atlas-desktop.png') });
      for (const width of [320, 375, 540, 768, 820, 851, 1024, 1280]) {
        await page.setViewportSize({ width, height: 840 });
        const layout = await page.evaluate(() => ({
          fits: document.documentElement.scrollWidth <= window.innerWidth,
          content: document.querySelector('.main-shell')!.getBoundingClientRect().width,
        }));
        assert.ok(layout.fits && layout.content >= width * 0.7, `Dashboard layout at ${width}px`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      const privateAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      assert.deepEqual(privateAudit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) })), []);

      await page.keyboard.press('Control+k');
      const palette = page.getByRole('dialog', { name: 'Cari di atlas' });
      const field = palette.getByRole('searchbox');
      await field.waitFor();
      assert.ok(await field.evaluate(input => input === document.activeElement));
      await palette.screenshot({ path: resolve(out, 'search-desktop.png') });
      const searchAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      assert.deepEqual(searchAudit.violations.map(item => item.id), []);
      await field.fill('nepal');
      await palette.getByRole('button', { name: /Nepal/ }).waitFor();
      await field.press('ArrowDown');
      assert.ok(await palette.getByRole('button', { name: /Nepal/ }).evaluate(el => el === document.activeElement));
      await page.keyboard.press('ArrowUp');
      await field.press('Enter');
      await page.getByRole('dialog').getByRole('heading', { name: 'Nepal', exact: true }).waitFor();
      await page.getByRole('dialog').getByRole('button', { name: 'Tutup', exact: true }).click();

      const lookup = await browser.newPage({ viewport: { width: 320, height: 670 }, reducedMotion: 'reduce' });
      const samples = Array.from({ length: 26 }, (_, i) => ({
        id: 'sample-' + i, kind: 'journal', related: [],
        data: { title: 'Rencana ' + i, body: 'Arsip perjalanan', status: 'planned' },
      }));
      await lookup.route(base + '/api/atlas', route => route.fulfill({ json: { ...seed, entries: [
        ...seed.entries, ...samples,
        { id: 'future', kind: 'letters', related: [], data: { title: 'Surat besok', target_date: '2099-01-01',
          body: 'HiddenLetterText', notes: 'HiddenLetterNote', status: 'planned' } },
      ] } }));
      await lookup.goto(base + '/atlas');
      await lookup.getByRole('button', { name: 'Cari di atlas' }).click();
      const finder = lookup.getByRole('dialog');
      const query = finder.getByRole('searchbox');
      await query.fill('Arsip perjalanan');
      const more = finder.getByRole('button', { name: /Tampilkan lebih banyak/ });
      await more.click();
      await more.click();
      await finder.getByRole('button', { name: /Rencana 25/ }).waitFor();
      assert.equal(await finder.locator('[data-command]').count(), 26);
      assert.ok(await finder.evaluate(el => el.scrollWidth <= el.clientWidth));
      await finder.getByRole('button', { name: 'Hapus pencarian' }).click();
      assert.equal(await query.inputValue(), '');
      await query.fill('HiddenLetterNote');
      await finder.getByText('Belum ada yang cocok').waitFor();
      await query.fill('Surat besok');
      await finder.getByRole('button', { name: /Surat besok/ }).click();
      await finder.getByText(/Surat dijadwalkan/).waitFor();
      assert.equal(await finder.getByRole('button', { name: 'Edit' }).count(), 0);
      assert.doesNotMatch(await finder.innerText(), /HiddenLetter/);
      await lookup.close();

      await page.getByRole('link', { name: 'Jurnal', exact: true }).click();
      await page.locator('.page-heading').getByRole('button', { name: 'Tambah entri' }).click();
      const draft = page.getByRole('dialog');
      await draft.locator('textarea[name="body"]').fill('Keep this draft');
      const canLeave = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
      assert.equal(await canLeave(), false);
      const prompts: string[] = [];
      page.once('dialog', dialog => { prompts.push(dialog.message()); void dialog.dismiss(); });
      await draft.getByRole('button', { name: 'Batal', exact: true }).click();
      assert.deepEqual(prompts, ['Tutup dan buang perubahan draf yang belum disimpan?']);
      assert.equal(await draft.locator('textarea[name="body"]').inputValue(), 'Keep this draft');
      page.once('dialog', dialog => { prompts.push(dialog.message()); void dialog.accept(); });
      await page.keyboard.press('Escape');
      await draft.waitFor({ state: 'hidden' });
      assert.equal(prompts.length, 2);
      assert.equal(await canLeave(), true);

      await page.getByRole('link', { name: 'Daftar Barang' }).click();
      await page.getByRole('heading', { level: 1, name: 'Daftar Barang' }).waitFor();
      await page.getByRole('button', { name: 'Tambah entri' }).click();
      const editor = page.getByRole('dialog');
      await editor.getByLabel('Judul', { exact: true }).fill('QA sample wishlist');
      page.once('dialog', dialog => void dialog.dismiss());
      await editor.getByRole('button', { name: 'Tutup', exact: true }).click();
      assert.equal(await editor.getByLabel('Judul', { exact: true }).inputValue(), 'QA sample wishlist');
      await editor.getByLabel('Harga target (IDR)').fill('100000');
      await editor.getByLabel('Tabungan (IDR)').fill('25000');
      await editor.getByText('Foto sampul', { exact: true }).click();
      await editor.locator('details').filter({ hasText: 'Foto sampul' }).locator('input[type=file]').setInputFiles(resolve('public', 'bromo-small.webp'));
      await editor.getByLabel('Deskripsi alternatif foto').fill('QA volcano');
      await editor.locator('.photo-picker img').first().evaluate((image: HTMLImageElement) => image.decode());
      await editor.locator('.photo-picker').first().scrollIntoViewIfNeeded();
      await editor.screenshot({ path: resolve(out, 'editor-photo.png') });
      await editor.getByText('Foto tambahan', { exact: true }).click();
      const albumEditor = editor.locator('details').filter({ hasText: 'Foto tambahan' });
      await albumEditor.locator('input[type=file]').setInputFiles(resolve('public', 'bromo-small.webp'));
      await albumEditor.getByLabel('Deskripsi alternatif foto').fill('QA additional volcano');
      await editor.getByRole('button', { name: 'Simpan', exact: true }).click();
      await page.getByText('Perubahan disimpan.', { exact: true }).waitFor();
      await page.getByRole('searchbox').fill('QA sample wishlist');
      const sample = page.getByRole('button', { name: 'QA sample wishlist', exact: true });
      await sample.waitFor();
      await sample.click();
      await page.getByRole('dialog').getByText('25%', { exact: true }).waitFor();
      await page.getByRole('dialog').getByRole('img', { name: 'QA volcano' }).waitFor();
      await page.getByRole('dialog').getByRole('img', { name: 'QA additional volcano' }).waitFor();
      const albumPhoto = page.getByRole('dialog').getByRole('link', { name: 'Unduh foto QA additional volcano' });
      const albumUrl = await albumPhoto.getAttribute('href');
      assert.ok(albumUrl);
      assert.equal((await page.request.delete(base + albumUrl, { headers: { Origin: base } })).status(), 409);
      page.once('dialog', dialog => void dialog.accept());
      const deletedPhoto = page.waitForResponse(response => response.url().endsWith(albumUrl) && response.request().method() === 'DELETE');
      await page.getByRole('button', { name: 'Hapus berkas foto QA additional volcano' }).click();
      assert.ok((await deletedPhoto).ok());
      assert.equal((await page.request.get(base + albumUrl)).status(), 404);
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      const replacement = editor.locator('details').filter({ hasText: 'Foto sampul' });
      await replacement.locator('input[type=file]').setInputFiles(resolve('public', 'catalog', 'nepal-annapurna.webp'));
      await replacement.getByText('nepal-annapurna.webp').waitFor();
      const altText = replacement.getByLabel('Deskripsi alternatif foto');
      assert.equal(await altText.inputValue(), '');
      await replacement.getByRole('button', { name: 'Batalkan pilihan foto' }).click();
      assert.equal(await altText.inputValue(), 'QA volcano');
      await editor.getByLabel('Judul', { exact: true }).fill('QA sample edited');
      await editor.getByRole('button', { name: 'Simpan', exact: true }).click();
      await page.getByRole('heading', { name: 'QA sample edited' }).waitFor();
      await page.reload();
      await page.getByRole('searchbox').fill('QA sample edited');
      await page.getByRole('button', { name: 'QA sample edited', exact: true }).click();
      await page.getByRole('button', { name: 'Hapus', exact: true }).click();
      await page.getByRole('button', { name: 'Konfirmasi', exact: true }).click();
      await page.getByText('Entri dihapus.', { exact: true }).waitFor();
      await page.getByText('Tidak ada hasil untuk filter ini.', { exact: true }).waitFor();

      await page.getByRole('link', { name: 'Pengaturan' }).click();
      await page.getByLabel('Tema').selectOption('light');
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
      await page.getByLabel('Bahasa').selectOption('en');
      await page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor();
      await page.getByRole('status').filter({ hasText: 'Changes saved.' }).waitFor();
      await page.getByRole('link', { name: 'Destinations', exact: true }).click();
      await page.getByRole('button', { name: 'Nepal', exact: true }).click();
      await page.getByRole('dialog').getByText(/shore of Phewa Lake/).waitFor();
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await page.getByRole('link', { name: 'Settings', exact: true }).click();
      await page.getByLabel('Language').selectOption('zh');
      await page.getByRole('heading', { name: '设置', level: 1 }).waitFor();
      await page.reload();
      await page.getByRole('heading', { name: '设置', level: 1 }).waitFor();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      await page.getByRole('link', { name: '目的地', exact: true }).click();
      await page.getByRole('searchbox').fill('尼泊尔');
      await page.getByRole('button', { name: '尼泊尔', exact: true }).click();
      await page.getByRole('dialog').getByRole('heading', { name: '尼泊尔', exact: true }).waitFor();
      await page.getByRole('dialog').getByText(/从加德满都的古老寺庙/).waitFor();
      await page.getByRole('button', { name: '关闭', exact: true }).click();
      await page.getByRole('link', { name: '设置', exact: true }).click();
      const exportResponse = await page.request.get(`${base}/api/atlas?export=1`);
      assert.match(exportResponse.headers()['content-disposition'], /attachment; filename="lifeatlas-backup-demo-/);
      const exported = (await exportResponse.json()) as { entries: Entry[] };
      assert.equal(exported.entries.some(item => item.data.title.startsWith('QA sample')), false);
      assert.equal(exported.entries.find(item => item.id === nepalId)?.data.reference_images?.length, 2);
      await page.getByLabel('语言').selectOption('id');
      await page.getByRole('heading', { name: 'Pengaturan', level: 1 }).waitFor();
      const savedNotice = page.getByRole('status').filter({ hasText: 'Perubahan disimpan.' });
      await savedNotice.getByRole('button', { name: 'Tutup', exact: true }).click();
      await page.getByText(/Mode demo aktif/).waitFor();
      const backup = page.getByLabel('Periksa cadangan JSON');
      const inspect = (entries: Entry[]) => backup.setInputFiles({
        name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...exported, entries })),
      });
      await inspect([...exported.entries, exported.entries[0]]);
      await page.getByRole('alert').filter({ hasText: 'ID entri yang sama' }).waitFor();
      await inspect(exported.entries);
      const report = page.locator('.backup-report');
      await report.getByText('Struktur entri dan tautan valid').waitFor();
      assert.equal(await report.locator('dd').first().textContent(), exported.entries.length.toLocaleString('id'));
      assert.equal(await page.getByRole('progressbar', { name: 'Ukuran data pengaturan' }).getAttribute('max'), '200000');
      await page.setViewportSize({ width: 320, height: 820 });
      await report.scrollIntoViewIfNeeded();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: resolve(out, 'backup-mobile.png') });
      assert.equal(await backup.inputValue(), '');
      await page.getByRole('button', { name: 'Tutup pemeriksaan' }).click();
      await report.waitFor({ state: 'detached' });
      await page.getByText('Cara memulihkan cadangan').click();
      await page.getByText(/Gunakan restore-local/).waitFor();
      for (const width of [375, 720, 850, 851, 1024, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Settings overflow at ' + width);
      }
      await page.screenshot({ path: resolve(out, 'settings-desktop.png'), fullPage: true });
      const settingsAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      assert.deepEqual(settingsAudit.violations.map(item => item.id), []);
      await page.getByLabel('Tema').selectOption('dark');
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');

      await page.locator('a.nav-link[href="/atlas?view=budget"]').click();
      await page.locator('.budget-grid').waitFor();
      const budgetAudit = await new AxeBuilder({ page }).include('.budget-grid').withTags(['wcag2a', 'wcag2aa']).analyze();
      assert.deepEqual(budgetAudit.violations.map(item => item.id), []);
      await page.getByRole('link', { name: 'Destinasi' }).click();
      await page.getByRole('heading', { name: 'Jelajahi destinasi' }).waitFor();
      await page.locator('.destination-hero img').evaluate((image: HTMLImageElement) => image.decode());
      await page.getByText('Perubahan disimpan.', { exact: true }).waitFor({ state: 'hidden' });
      await page.screenshot({ path: resolve(out, 'destinations-desktop.png'), fullPage: true });
      assert.ok(await page.locator('.destination-page').evaluate(node => Number.parseFloat(getComputedStyle(node).animationDuration) < 0.001));
      const galleryAudit = await new AxeBuilder({ page }).include('.destination-page').withTags(['wcag2a', 'wcag2aa']).analyze();
      assert.deepEqual(galleryAudit.violations.map(item => item.id), []);
      for (const width of [1024, 768]) {
        await page.setViewportSize({ width, height: 950 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.getByLabel('Negara atau wilayah').selectOption('Nepal');
      await page.getByLabel('Benua', { exact: true }).selectOption('asia');
      const library = page.locator('.destination-library');
      await library.getByRole('searchbox').fill('Nepal');
      await library.getByRole('button', { name: 'Daftar', exact: true }).click();
      await page.locator('.destination-results-list .destination-card').waitFor();
      await library.getByRole('button', { name: 'Galeri', exact: true }).click();
      await page.locator('.destination-results-gallery .destination-card').waitFor();
      const favorite = library.getByRole('button', { name: 'Favoritkan · Nepal', exact: true });
      await favorite.click();
      await favorite.and(page.locator('[aria-pressed="true"]')).waitFor();
      await library.getByRole('button', { name: 'Favorit', exact: true }).click();
      await library.getByRole('button', { name: 'Nepal', exact: true }).click();
      const nepal = page.getByRole('dialog');
      await nepal.getByText(/Mulai dari kuil dan alun-alun/).waitFor();
      const cover = nepal.getByRole('img', { name: /Annapurna/ });
      const gallery = nepal.getByRole('img', { name: /Durbar Square/ });
      for (const image of [cover, gallery]) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate((node: HTMLImageElement) => node.decode());
      }
      await nepal.getByRole('button', { name: /Lihat foto · .*Annapurna/ }).click();
      const lightbox = page.locator('.destination-lightbox');
      await lightbox.getByText('1 / 2', { exact: true }).waitFor();
      await page.waitForFunction(() => {
        const node = document.querySelector('.destination-lightbox');
        if (!node || getComputedStyle(node).opacity !== '1') return false;
        const { x, y, width, height } = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
      await page.keyboard.press('ArrowRight');
      await lightbox.getByText('2 / 2', { exact: true }).waitFor();
      await lightbox.getByRole('img', { name: /Durbar Square/ }).waitFor();
      await page.keyboard.press('Escape');
      await lightbox.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();
      const world = page.waitForResponse(response => response.url().endsWith('/world.geojson'));
      await page.getByRole('button', { name: 'Peta', exact: true }).click();
      await page.locator('.map-marker[aria-label="Nepal · Kathmandu"]').waitFor();
      await page.locator('.maplibregl-canvas').waitFor();
      assert.ok((await world).ok());
      await page.goto(`${base}/atlas?view=destinations`);
      await page.getByRole('heading', { name: 'Destinasi', level: 1 }).waitFor();
      const markerResponse = await page.request.put(`${base}/api/atlas`, {
        headers: { Origin: base }, data: { id: 'qa-pinned-place', kind: 'indonesia', data: {
          title: 'QA pinned place', status: 'planned', latitude: 0, longitude: 0, priority: 'high', target_age: 26,
          coordinate_source: 'https://example.com/qa-coordinate-source',
        } },
      });
      assert.ok(markerResponse.ok());
      const pinnedEntry = await markerResponse.json() as Entry;
      await page.reload();
      await page.getByLabel('Prioritas', { exact: true }).selectOption('high');
      await page.getByLabel('Target usia', { exact: true }).selectOption('26');
      await page.getByLabel('Urutkan', { exact: true }).selectOption('age');
      await page.getByRole('button', { name: 'QA pinned place', exact: true }).waitFor();
      const referenceResponse = await page.request.get(`${base}/api/destination-media/${mediaFile}`);
      assert.equal(referenceResponse.headers()['content-type'], 'image/webp');
      assert.equal(await requestStatus(`${base}/api/destination-media/${mediaFile}`, { Host: 'outside.example' }), 403);
      await page.getByRole('button', { name: 'Peta', exact: true }).click();
      const pin = page.locator('.map-marker[aria-label="QA pinned place"]');
      await pin.waitFor();
      await pin.click();
      await page.getByRole('dialog').getByRole('heading', { name: 'QA pinned place' }).waitFor();
      await page.getByRole('dialog').getByRole('button', { name: 'Tutup', exact: true }).click();
      await page.getByRole('button', { name: 'Globe 3D', exact: true }).click();
      const globe = page.locator('.map-explorer[data-projection="globe"][data-map-status="ready"]');
      await globe.locator('.map-locations button[data-place-id="qa-pinned-place"]').click();
      await globe.locator('.map-marker[data-place-id="qa-pinned-place"][data-selected="true"]').waitFor();
      await globe.getByRole('button', { name: 'Buka detail destinasi' }).click();
      await page.getByRole('dialog').getByRole('heading', { name: 'QA pinned place' }).waitFor();
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();
      assert.ok((await page.request.delete(`${base}/api/atlas`, { headers: { Origin: base },
        data: { id: pinnedEntry.id, updatedAt: pinnedEntry.updatedAt } })).ok());
      await page.getByRole('link', { name: 'Linimasa' }).click();
      await page.locator('.chapter-row').first().waitFor();
      assert.equal(await page.locator('.chapter-row').count(), demoSeed.age_chapters.length);
      assert.equal(await page.locator('.timeline-targets li').count(), demoSeed.age_chapters.flatMap(chapter => chapter.items).length);
      await page.getByRole('link', { name: 'Koleksi', exact: true }).click();
      await page.getByRole('button', { name: /\bNepal\b/ }).waitFor();
      const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
      await mobile.goto(base);
      await mobile.locator('.landing-hero img').evaluate((image: HTMLImageElement) => image.decode());
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await mobile.screenshot({ path: resolve(out, 'landing-mobile.png') });
      await mobile.goto(`${base}/atlas`);
      await mobile.getByRole('heading', { name: 'Koleksi' }).waitFor();
      await mobile.getByRole('button', { name: 'Foto sebelumnya', exact: true }).click();
      await mobile.getByRole('heading', { name: 'Durbar Square' }).waitFor();
      await mobile.getByRole('button', { name: 'Foto berikutnya', exact: true }).click();
      await mobile.locator('.dashboard-hero img').evaluate((image: HTMLImageElement) => image.decode());
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.ok(await mobile.locator('.dashboard-hero .landscape-controls button').evaluateAll(buttons =>
        buttons.length === 2 && buttons.every(button => getComputedStyle(button).backgroundColor !== 'rgb(255, 255, 255)')));
      await mobile.screenshot({ path: resolve(out, 'atlas-mobile.png') });
      await mobile.getByRole('button', { name: 'Menu', exact: true }).click();
      await mobile.getByRole('link', { name: 'Destinasi' }).click();
      await mobile.getByRole('heading', { name: 'Destinasi', level: 1 }).waitFor();
      await mobile.getByRole('button', { name: 'Terang', exact: true }).click();
      await mobile.waitForFunction(() => document.documentElement.dataset.theme === 'light');
      await mobile.locator('.destination-hero img').evaluate((image: HTMLImageElement) => image.decode());
      const mobileFilters = mobile.getByRole('button', { name: 'Filter destinasi' });
      await mobileFilters.click();
      assert.equal(await mobile.getByLabel('Negara atau wilayah', { exact: true }).isVisible(), true);
      assert.equal(await mobileFilters.getAttribute('aria-expanded'), 'true');
      await mobileFilters.click();
      await mobile.getByText('Perubahan disimpan.', { exact: true }).waitFor({ state: 'hidden' });
      await mobile.screenshot({ path: resolve(out, 'destinations-mobile.png'), fullPage: true });
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      assert.deepEqual(failure, []);
      console.log(`Screenshots: ${out}`);
    } finally { await browser.close(); }
  } finally { server.kill(); }
});

test('Phase 5 planning connects savings, milestones, age targets and a persistent accessible board', { timeout: 100_000 }, async () => {
  const id = randomUUID();
  const base = `http://127.0.0.1:${await freePort()}`;
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', new URL(base).port],
    { env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', LIFEATLAS_TEST_DATA_ID: id, LIFEATLAS_DEMO: '1',
      NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', NEXT_PUBLIC_MAP_STYLE_URL: '' }, stdio: 'ignore' });
  try {
    for (let attempt = 0; ; attempt++) {
      if (await fetch(base).then(response => response.ok).catch(() => false)) break;
      assert.ok(attempt < 55 && server.exitCode == null);
      await setTimeout(240);
    }
    const browser = await chromium.launch({ executablePath });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, reducedMotion: 'reduce' });
      const save = async (entry: Entry) => {
        const response = await page.request.put(base + '/api/atlas', { headers: { Origin: base }, data: entry });
        assert.ok(response.ok(), `Fixture write responded HTTP ${response.status()}`);
        return response.json() as Promise<Entry>;
      };
      const newEntry = (id: string, kind: Entry['kind'], title: string, data: Partial<Entry['data']> = {}, related: string[] = []): Entry =>
        ({ id, kind, data: { title, status: 'planned', ...data }, related });
      await save(newEntry('qa-planning-wish', 'wishlist', 'QA Savings item',
        { price_idr: 1_000_000, saved_idr: 100_000, target_age: 32, desire: 'high', priority: 'medium', category: 'QA Travel' }));
      await save(newEntry('qa-planning-goal', 'goals', 'QA Milestone goal', { target_age: 32, checklist: [{ text: 'Verify milestone', done: false }] }));
      await save(newEntry('qa-planning-trip', 'experiences', 'QA Bucket list', { target_age: 32, checklist: [{ text: 'Verify experience', done: false }] }, [nepalId]));
      const vision = ['A', 'B', 'C'];
      for (const card of vision) await save(newEntry('qa-vision-' + card.toLowerCase(), 'vision', 'QA Board ' + card,
        { body: 'QA Board note ' + card, target_year: card === 'A' ? 2027 : 2028, target_age: 32, category: 'QA Board' },
        card === 'A' ? [nepalId] : []));

      await page.goto(base + '/atlas?view=wishlist');
      await page.getByRole('heading', { name: 'Daftar Barang', level: 1 }).waitFor();
      await page.getByLabel('Tingkat keinginan', { exact: true }).selectOption('high');
      await page.getByRole('button', { name: 'Daftar', exact: true }).click();
      await page.locator('.destination-results-list [data-planning-card="qa-planning-wish"]').waitFor();
      await page.getByRole('button', { name: 'Galeri', exact: true }).click();
      const favorite = page.getByRole('button', { name: 'Favoritkan · QA Savings item', exact: true });
      await favorite.click();
      await favorite.and(page.locator('[aria-pressed="true"]')).waitFor();
      await page.reload();
      await favorite.and(page.locator('[aria-pressed="true"]')).waitFor();
      await page.getByRole('button', { name: 'QA Savings item', exact: true }).click();
      const simulation = page.locator('.savings-calculator');
      await simulation.getByLabel('Jangka waktu dalam bulan').fill('3');
      await simulation.getByText('IDR 300.000', { exact: true }).waitFor();
      await simulation.getByLabel('Harga target (IDR)').fill('400000');
      await simulation.getByText('IDR 100.000', { exact: true }).waitFor();
      const afterSimulation = await fetch(base + '/api/atlas').then(response => response.json()) as { entries: Entry[] };
      assert.equal(afterSimulation.entries.find(entry => entry.id === 'qa-planning-wish')?.data.price_idr, 1_000_000);
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();

      for (const [view, title, step] of [
        ['goals', 'QA Milestone goal', 'Verify milestone'], ['experiences', 'QA Bucket list', 'Verify experience'],
      ]) {
        await page.goto(base + '/atlas?view=' + view);
        await page.getByRole('button', { name: title, exact: true }).click();
        const dialog = page.getByRole('dialog');
        const checkbox = dialog.getByRole('checkbox', { name: step });
        const write = page.waitForResponse(response => response.url().endsWith('/api/atlas') && response.request().method() === 'PUT');
        await checkbox.click();
        assert.ok((await write).ok());
        await checkbox.and(page.locator(':checked')).waitFor();
        await dialog.getByRole('button', { name: 'Tandai tercapai', exact: true }).waitFor();
        if (view === 'experiences') await dialog.getByRole('button', { name: /Nepal/ }).waitFor();
        await dialog.getByRole('button', { name: 'Tutup', exact: true }).click();
      }

      await page.goto(base + '/atlas?view=timeline');
      const before = page.locator('.before-panel');
      await before.getByLabel('Target usia', { exact: true }).selectOption('32');
      await before.getByLabel('Kategori', { exact: true }).selectOption('wishlist');
      await before.getByRole('button', { name: /QA Savings item/ }).click();
      await page.getByRole('dialog').getByRole('heading', { name: 'QA Savings item' }).waitFor();
      await page.getByRole('button', { name: 'Tutup', exact: true }).click();

      await page.goto(base + '/atlas?view=vision');
      const card = (letter: string) => page.locator(`[data-planning-card="qa-vision-${letter.toLowerCase()}"]`);
      const firstCard = () => page.locator('[data-planning-card]').first().getAttribute('data-planning-card');
      await card('A').waitFor();
      await page.getByLabel('Tahun target', { exact: true }).selectOption('2028');
      await card('A').waitFor({ state: 'hidden' });
      await page.getByLabel('Tahun target', { exact: true }).selectOption('');
      const preview = card('A').getByRole('button', { name: 'Pratinjau layar penuh' });
      await preview.click();
      await page.locator('.destination-lightbox img').first().waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.destination-lightbox').waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Daftar', exact: true }).click();
      const grip = card('B').getByRole('button', { name: 'Geser kartu' });
      await grip.scrollIntoViewIfNeeded();
      const [from, to] = await Promise.all([grip.boundingBox(), card('A').boundingBox()]);
      assert.ok(from && to);
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 7 });
      await page.mouse.up();
      await page.waitForFunction(() => document.querySelector('[data-planning-card]')?.getAttribute('data-planning-card') === 'qa-vision-b');
      await card('C').getByRole('button', { name: 'Pindah lebih awal' }).click();
      await page.waitForFunction(() => document.querySelectorAll('[data-planning-card]')[1]?.getAttribute('data-planning-card') === 'qa-vision-c');
      await page.reload();
      await card('C').waitFor();
      assert.equal(await firstCard(), 'qa-vision-b');

      const mobile = await browser.newPage({ viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await mobile.goto(base + '/atlas?view=vision');
      const filters = mobile.getByRole('button', { name: 'Filter koleksi' });
      await filters.click();
      assert.equal(await mobile.getByLabel('Tahun target', { exact: true }).isVisible(), true);
      await filters.click();
      await mobile.getByRole('button', { name: 'Daftar', exact: true }).click();
      const second = mobile.locator('[data-planning-card="qa-vision-c"] button.planning-drag');
      await second.scrollIntoViewIfNeeded();
      const [touchFrom, touchTo] = await Promise.all([second.boundingBox(), mobile.locator('[data-planning-card="qa-vision-b"]').boundingBox()]);
      assert.ok(touchFrom && touchTo);
      const device = await mobile.context().newCDPSession(mobile);
      const point = (box: typeof touchFrom) => ({ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
      await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(touchFrom)] });
      await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(touchTo)] });
      await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await mobile.waitForFunction(() => document.querySelector('[data-planning-card]')?.getAttribute('data-planning-card') === 'qa-vision-c');
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.setViewportSize({ width: 820, height: 900 });
      await page.reload();
      await card('A').waitFor();
      assert.equal(await firstCard(), 'qa-vision-c');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const snapshot = await fetch(base + '/api/atlas').then(response => response.json()) as { entries: Entry[] };
      let settings = snapshot.entries.find(entry => entry.kind === 'settings');
      assert.ok(settings);
      for (const [language, theme, heading] of [['en', 'light', 'Wishlist'], ['zh', 'dark', '愿望清单']] as const) {
        settings = await save({ ...settings, data: { ...settings.data, language, theme } });
        await page.goto(base + '/atlas?view=wishlist');
        await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
        await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme);
      }
    } finally { await browser.close(); }
  } finally { server.kill(); }
});
