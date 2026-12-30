import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import { chromium } from 'playwright';
import sharp from 'sharp';

async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

test('cloud sessions preserve drafts on expiry and enforce account, recovery, invite and revocation checks', { timeout: 100_000 }, async () => {
  const demoPassword = 'synthetic-initial-a';
  const owner = { id: randomUUID(), email: 'owner@example.test', password: demoPassword, admitted: true };
  const invited = { id: randomUUID(), email: 'invite@example.test', password: '', admitted: true };
  const denied = { id: randomUUID(), email: 'denied@example.test', password: demoPassword, admitted: false };
  const alternate = { id: randomUUID(), email: 'alternate@example.test', password: demoPassword, admitted: true };
  const accounts = [owner, invited, denied, alternate];
  const sessions = new Map<string, typeof owner>();
  const links = new Map<string, { user: typeof owner; type: string }>();
  const inviteToken = createHash('sha256').update(randomUUID()).digest('hex');
  links.set(inviteToken, { user: invited, type: 'invite' });
  let recoveryToken = '';
  let recoveryUnavailable = false;
  let blockReads = false;

  const userData = (account: typeof owner) => ({
    id: account.id, aud: 'authenticated', role: 'authenticated', email: account.email,
    app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
  });
  function session(account: typeof owner) {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const pack = (item: object) => Buffer.from(JSON.stringify(item)).toString('base64url');
    const access = [pack({ alg: 'HS256', typ: 'JWT' }), pack({ sub: account.id, role: 'authenticated', exp: expires, nonce: randomUUID() }),
      Buffer.from(randomUUID()).toString('base64url')].join('.');
    sessions.set(access, account);
    return { access_token: access, refresh_token: randomUUID(), expires_in: 3600, expires_at: expires, token_type: 'bearer', user: userData(account) };
  }
  const uploads = new Map<string, Buffer>();
  const auth = createServer(async (request, response) => {
    const send = (status: number, payload: unknown) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
    const method = request.method;
    const path = request.url?.split('?')[0];
    const token = request.headers.authorization?.replace(/^Bearer /i, '') ?? '';
    const current = sessions.get(token);
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      if (method === 'POST' && current?.admitted && path?.startsWith('/storage/v1/object/lifeatlas-media/' + current.id + '/')) {
        uploads.set(path.split('/').at(-1)!, Buffer.concat(chunks));
        return send(200, { Key: path });
      }
      const raw = Buffer.concat(chunks).toString();
      const body = raw ? JSON.parse(raw) : {};
      if (path === '/auth/v1/token' && method === 'POST') {
        const account = accounts.find(item => item.email === body.email && item.password === body.password);
        return account ? send(200, session(account)) : send(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' });
      }
      if (path === '/auth/v1/recover' && method === 'POST') {
        if (recoveryUnavailable) return send(500, { message: 'Fixture unavailable' });
        const account = accounts.find(item => item.email === body.email);
        if (account) {
          recoveryToken = createHash('sha256').update(randomUUID()).digest('hex');
          links.set(recoveryToken, { user: account, type: 'recovery' });
        }
        return send(200, {});
      }
      if (path === '/auth/v1/verify' && method === 'POST') {
        const link = links.get(body.token_hash);
        if (!link || link.type !== body.type) return send(403, { code: 'otp_expired', msg: 'Expired link' });
        links.delete(body.token_hash);
        return send(200, session(link.user));
      }
      if (path === '/auth/v1/user' && current) {
        if (method === 'PUT') current.password = body.password;
        return send(200, userData(current));
      }
      if (path === '/auth/v1/logout') {
        sessions.delete(token);
        return response.writeHead(204).end();
      }
      if (path === '/rest/v1/rpc/lifeatlas_has_access') return send(200, current?.admitted ?? false);
      if (path === '/rest/v1/rpc/lifeatlas_save_entry' && current?.admitted && body.entry_kind === 'wishlist') {
        return send(200, { id: body.entry_id, kind: body.entry_kind, payload: body.body, updated_at: '2026-01-02T00:00:00Z' });
      }
      if (path === '/rest/v1/lifeatlas_entries' && current?.admitted) {
        const id = current === owner ? 'fixture-owner' : 'fixture-invited';
        return blockReads ? send(503, { code: 'PGRST001', message: 'Temporary fixture failure' }) : send(200, [{
          id, kind: 'goals', payload: { title: 'Private ' + id, status: 'planned' }, updated_at: '2026-01-01T00:00:00Z', lifeatlas_links: [],
        }]);
      }
      if (path === '/rest/v1/lifeatlas_import_receipts' && current?.admitted) return send(200, []);
      return send(401, { code: 'bad_jwt', message: 'Session missing' });
    } catch { return send(500, { message: 'Fixture error' }); }
  });
  const authPort = await listen(auth);
  const reserve = createServer();
  const appPort = await listen(reserve);
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const base = `http://127.0.0.1:${appPort}`;
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(appPort)], {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${authPort}`,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture', LIFEATLAS_STAGING_PROJECT_REF: 'local', LIFEATLAS_APP_URL: base,
      NEXT_PUBLIC_MAP_STYLE_URL: '', LIFEATLAS_TEST_DATA_ID: randomUUID(), LIFEATLAS_DEMO: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let diagnostics = '';
  child.stdout.on('data', chunk => { diagnostics += chunk; });
  child.stderr.on('data', chunk => { diagnostics += chunk; });
  try {
    for (let attempt = 0; ; attempt++) {
      if (await fetch(base).then(result => result.ok).catch(() => false)) break;
      assert.ok(attempt < 70 && child.exitCode == null, diagnostics);
      await setTimeout(250);
    }
    const knownChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    const executablePath = process.env.LIFEATLAS_CHROME ?? (existsSync(knownChrome) ? knownChrome : undefined);
    const browser = await chromium.launch({ executablePath });
    try {
      const context = await browser.newContext({ viewport: { width: 1350, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const logIn = async (email: string, password: string) => {
        await page.getByLabel('Email', { exact: true }).fill(email);
        await page.getByLabel('Kata sandi', { exact: true }).fill(password);
        await page.getByRole('button', { name: 'Masuk ke atlas' }).click();
      };
      const signOut = async () => {
        await page.goto(`${base}/atlas?view=settings`);
        await page.getByRole('button', { name: 'Keluar' }).click();
        await page.waitForURL(base + '/');
        assert.equal((await page.request.get(base + '/api/atlas')).status(), 401);
      };
      assert.equal((await page.request.get(base + '/api/atlas')).status(), 401);
      await page.goto(base + '/atlas');
      await page.waitForURL(base + '/login');
      await logIn(denied.email, demoPassword);
      await page.getByRole('alert').getByText(/belum diberi akses/).waitFor();
      await logIn(owner.email, demoPassword);
      await page.waitForURL(base + '/atlas');
      await page.getByText('Terhubung ke Supabase', { exact: true }).waitFor();
      assert.ok((await context.cookies()).some(cookie => cookie.name.includes('-auth-token') && cookie.httpOnly));
      await page.getByRole('link', { name: 'Pengaturan' }).click();
      const reveal = page.getByRole('button', { name: 'Lihat detail akun' });
      await reveal.waitFor();
      const privacy = page.locator('.privacy-panel');
      assert.ok(!(await privacy.textContent())?.includes(owner.id));
      assert.ok(!(await privacy.textContent())?.includes(owner.email));
      await reveal.click();
      await privacy.getByText(owner.id, { exact: true }).waitFor();
      assert.ok((await privacy.textContent())?.includes(owner.email));
      await page.getByRole('button', { name: 'Sembunyikan detail akun' }).click();
      assert.ok(!(await privacy.textContent())?.includes(owner.id));
      await page.getByRole('link', { name: 'Daftar Barang' }).click();
      await page.getByRole('button', { name: 'Tambah entri' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Judul', { exact: true }).fill('Large photo fixture');
      await dialog.getByText('Foto sampul', { exact: true }).click();
      const cover = dialog.locator('details').filter({ hasText: 'Foto sampul' });
      const picker = cover.locator('input[type=file]');
      await picker.setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
      await cover.getByRole('alert').waitFor();
      assert.ok(await dialog.getByRole('button', { name: 'Simpan', exact: true }).isDisabled());
      await cover.getByRole('button', { name: 'Batalkan pilihan foto' }).click();
      assert.equal(uploads.size, 0);
      const large = await sharp(randomBytes(2000 * 1200 * 3), { raw: { width: 2000, height: 1200, channels: 3 } })
        .png({ compressionLevel: 0 }).toBuffer();
      assert.ok(large.length > 4_500_000 && large.length < 8 * 1024 * 1024);
      await picker.setInputFiles({ name: 'large.png', mimeType: 'image/png', buffer: large });
      await cover.getByText(/Siap diunggah/).waitFor();
      await cover.locator('img').evaluate((image: HTMLImageElement) => image.decode());
      assert.equal(uploads.size, 0);
      await cover.getByLabel('Deskripsi alternatif foto').fill('Fixture');
      // The session disappears after selection, before the first upload.
      sessions.clear();
      await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();
      const lock = page.getByRole('dialog', { name: 'Sesi berakhir' });
      await lock.waitFor();
      await page.keyboard.press('Escape');
      assert.ok(await lock.isVisible());
      const resume = async (email: string, password: string) => {
        await lock.getByLabel('Email', { exact: true }).fill(email);
        await lock.getByLabel('Kata sandi', { exact: true }).fill(password);
        await lock.getByRole('button', { name: 'Masuk dan lanjutkan' }).click();
      };
      await resume(alternate.email, demoPassword);
      await lock.getByRole('alert').getByText(/Gunakan akun yang sebelumnya/).waitFor();
      assert.equal((await page.request.get(base + '/api/atlas')).status(), 401);
      await resume(owner.email, demoPassword);
      await lock.waitFor({ state: 'hidden' });
      assert.equal(await dialog.getByLabel('Judul', { exact: true }).inputValue(), 'Large photo fixture');
      assert.equal(await cover.getByLabel('Deskripsi alternatif foto').inputValue(), 'Fixture');
      assert.equal(uploads.size, 0);
      const sent = page.waitForRequest(request => request.url() === base + '/api/media' && request.method() === 'POST');
      await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();
      const request = await sent;
      const response = await request.response();
      assert.equal(response?.status(), 201);
      await response.finished();
      const bytes = Number(await request.headerValue('content-length'));
      assert.ok(bytes > 0 && bytes < 4_500_000, `Multipart request: ${bytes} bytes`);
      await page.getByText('Perubahan disimpan.', { exact: true }).waitFor();
      assert.equal(uploads.size, 2);
      for (const [name, data] of uploads) {
        const meta = await sharp(data).metadata();
        assert.equal(meta.format, 'webp');
        assert.ok(data.length < 4_500_000);
        assert.equal(meta.width, name.endsWith('-thumb.webp') ? 520 : 1600);
      }
      console.log('Photo fixture (source, multipart, WebP bytes):', large.length, bytes, [...uploads.values()].map(item => item.length));
      const secondTab = await context.newPage();
      await secondTab.goto(base + '/atlas');
      await secondTab.getByText('Terhubung ke Supabase', { exact: true }).waitFor();
      await secondTab.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      blockReads = true;
      await page.reload();
      await page.getByText('Koneksi penyimpanan terputus', { exact: true }).waitFor();
      blockReads = false;
      await page.getByRole('button', { name: 'Coba lagi' }).click();
      await page.getByText('Terhubung ke Supabase', { exact: true }).waitFor();
      await signOut();
      await secondTab.waitForURL(base + '/login');
      const privateCached = await secondTab.evaluate(async () => (await Promise.all((await caches.keys()).map(async name =>
        (await (await caches.open(name)).keys()).some(key => /^\/(?:api\/|atlas|login|auth\/)/.test(new URL(key.url).pathname)),
      ))).some(Boolean));
      assert.equal(privateCached, false);
      await secondTab.close();

      await page.goto(base + '/login');
      await page.getByRole('button', { name: 'Lupa kata sandi' }).click();
      await page.getByLabel('Email', { exact: true }).fill(owner.email);
      recoveryUnavailable = true;
      await page.getByRole('button', { name: 'Kirim tautan pemulihan' }).click();
      await page.getByRole('alert').getByText(/Penyimpanan tidak dapat diakses/).waitFor();
      assert.equal(recoveryToken, '');
      recoveryUnavailable = false;
      await page.getByRole('button', { name: 'Kirim tautan pemulihan' }).click();
      await page.getByText(/Jika email terdaftar/).waitFor();
      assert.ok(recoveryToken);
      const change = async (token: string, type: string, password: string, expired = false) => {
        await page.goto(`${base}/auth/confirm?token_hash=${token}&type=${type}`);
        await page.getByLabel('Kata sandi', { exact: true }).fill(password);
        await page.getByLabel('Konfirmasi · Kata sandi', { exact: true }).fill(password);
        await page.getByRole('button', { name: 'Simpan', exact: true }).click();
        if (expired) {
          await page.getByRole('heading', { name: 'Tautan tidak berlaku' }).waitFor();
          assert.equal(await page.locator('input[type=password]').count(), 0);
          assert.equal((await page.request.get(base + '/api/atlas')).status(), 401);
          return;
        }
        await page.getByText(/Kata sandi telah disimpan/).waitFor();
      };
      await change(recoveryToken, 'recovery', 'synthetic-updated-b');
      await change(recoveryToken, 'recovery', 'synthetic-reuse-blocked', true);
      await page.getByRole('link', { name: 'Minta tautan baru' }).click();
      await page.waitForURL(base + '/login?recover=1');
      await page.getByRole('heading', { name: 'Lupa kata sandi' }).waitFor();
      await page.getByLabel('Email', { exact: true }).fill('unknown@example.test');
      await page.getByRole('button', { name: 'Kirim tautan pemulihan' }).click();
      await page.getByText(/Jika email terdaftar/).waitFor();
      await page.getByRole('button', { name: 'Masuk ke atlas' }).click();
      await logIn(owner.email, demoPassword);
      await page.getByRole('alert').getByText(/tidak cocok/).waitFor();
      await logIn(owner.email, 'synthetic-updated-b');
      await page.waitForURL(base + '/atlas');
      await signOut();
      await change(inviteToken, 'invite', 'synthetic-invited-c');
      await change(inviteToken, 'invite', 'synthetic-reuse-blocked', true);
      await page.getByText(/Minta undangan baru kepada pemilik/).waitFor();
      await page.getByRole('link', { name: 'Masuk ke atlas' }).click();
      await logIn(invited.email, 'synthetic-invited-c');
      await page.waitForURL(base + '/atlas');
      const switched = await (await page.request.get(base + '/api/atlas')).json() as { entries: { id: string }[] };
      assert.deepEqual(switched.entries.map(entry => entry.id), ['fixture-invited']);
      await page.getByText('Terhubung ke Supabase', { exact: true }).waitFor();
      invited.admitted = false;
      await page.getByRole('button', { name: 'Terang', exact: true }).click();
      await page.waitForURL(base + '/login?access=denied');
      await page.getByRole('alert').getByText(/belum diberi akses/).waitFor();
      assert.equal((await page.request.get(base + '/api/atlas')).status(), 403);
      const signedOut = await page.request.delete(base + '/api/auth', { headers: { Origin: base } });
      assert.ok(signedOut.ok());
      assert.equal((await page.request.get(base + '/api/atlas')).status(), 401);

      const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await mobile.goto(base + '/auth/confirm?type=recovery');
      await mobile.getByRole('link', { name: 'Minta tautan baru' }).waitFor();
      await mobile.goto(base + '/login');
      await mobile.getByLabel('Bahasa', { exact: true }).selectOption('zh');
      await mobile.getByRole('heading', { name: '登录图谱' }).waitFor();
      assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    } finally { await browser.close(); }
  } finally {
    child.kill();
    auth.closeAllConnections();
    await new Promise<void>(resolve => auth.close(() => resolve()));
  }
});
