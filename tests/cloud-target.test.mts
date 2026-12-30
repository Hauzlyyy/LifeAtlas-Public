import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { serviceOrigin, stagingOrigin } from '../lib/cloud-target.ts';

test('staging fixes the intended project origin and rejects unrelated or ambiguous origins', () => {
  const ref = 'abcdefghijklmnopqrst';
  assert.equal(stagingOrigin(`https://${ref}.supabase.co`, ref), `https://${ref}.supabase.co`);
  assert.equal(stagingOrigin('http://127.0.0.1:54321', 'local'), 'http://127.0.0.1:54321');
  assert.throws(() => stagingOrigin(`https://${ref}.supabase.co`, 'zzzzzzzzzzzzzzzzzzzz'));
  assert.throws(() => stagingOrigin(`https://${ref}.supabase.co.example.test`, ref));
  assert.throws(() => stagingOrigin('https://example.test', 'local'));
  assert.throws(() => serviceOrigin('https://example.test/path?mode=other'));
});

test('private cloud import is blocked before reading the snapshot without explicit authorization', () => {
  const result = spawnSync(process.execPath, ['scripts/cloud-import.mts', '--source', 'missing-fixture-path', '--apply'], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No connection was made/);
  assert.equal(result.stdout, '');
});
