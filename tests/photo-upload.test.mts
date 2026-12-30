import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import { checkPhotoSource, photoScale, preparePhoto } from '../lib/photo-upload.ts';
import { cloudPhotoBytes, maxPhotoBytes } from '../lib/photo-limits.ts';

test('photo dimensions never enlarge, preserve aspect ratio and enforce the pixel budget', () => {
  assert.deepEqual(photoScale(2000, 1200, 1600), { width: 1600, height: 960 });
  assert.deepEqual(photoScale(5000, 8000, 1600), { width: 1000, height: 1600 });
  assert.deepEqual(photoScale(1, 20000, 1600), { width: 1, height: 1600 });
  assert.deepEqual(photoScale(300, 400, 1600), { width: 300, height: 400 });
  assert.throws(() => photoScale(5001, 8000, 1600));
  assert.throws(() => photoScale(0, 20, 1600));
});

test('photo screening accepts still formats and rejects bad types, oversized input and animations', async () => {
  const source = await readFile('public/bromo-small.webp');
  const webp = new Uint8Array(source);
  const png = new Uint8Array(await sharp(source).png().toBuffer());
  const jpeg = new Uint8Array(await sharp(source).jpeg().toBuffer());
  const file = (data: Uint8Array<ArrayBuffer>, type: string) => new File([data], 'sample', { type: 'image/' + type });
  for (const valid of [file(webp, 'webp'), file(png, 'png'), file(jpeg, 'jpeg')]) await checkPhotoSource(valid);
  const animatedWebp = new Uint8Array(webp);
  animatedWebp.set(Buffer.from('VP8X'), 12);
  animatedWebp[20] |= 2;
  const animatedPng = new Uint8Array(png);
  animatedPng.set(Buffer.from('acTL'), 37);
  for (const invalid of [file(webp, 'jpeg'), file(jpeg, 'png'), file(png, 'gif'), file(animatedWebp, 'webp'),
    file(animatedPng, 'png'), file(new Uint8Array(), 'jpeg'), file(png.slice(0, 39), 'png'),
    new File([webp, new Uint8Array(maxPhotoBytes + 1 - webp.length)], 'oversize.webp', { type: 'image/webp' })]) {
    await assert.rejects(checkPhotoSource(invalid), /image/);
  }
});

test('local inputs up to 8 MiB and small cloud files are passed through byte for byte', async t => {
  const bytes = new Uint8Array(await readFile('public/bromo-small.webp'));
  let closed = 0;
  const create = async () => ({ width: 1500, height: 1000, close: () => { closed++; } });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: create });
  t.after(() => { Reflect.deleteProperty(globalThis, 'createImageBitmap'); });
  for (const [cloud, length] of [[false, maxPhotoBytes], [true, cloudPhotoBytes]] as const) {
    const file = new File([bytes, new Uint8Array(length - bytes.length)], 'image.webp', { type: 'image/webp' });
    assert.equal(await preparePhoto(file, cloud), file);
  }
  assert.equal(closed, 2);
});
