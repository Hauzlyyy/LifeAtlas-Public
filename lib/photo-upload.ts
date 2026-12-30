import { cloudPhotoBytes, maxPhotoBytes, maxPhotoEdge, maxPhotoPixels, photoTypes } from './photo-limits.ts';

// Reject mismatched formats and animations before a canvas can flatten them.
// The server always validates and decodes the transmitted file independently.
export async function checkPhotoSource(file: File) {
  if (!photoTypes.includes(file.type) || !file.size || file.size > maxPhotoBytes) throw new Error('image');
  const bytes = new DataView(await file.arrayBuffer());
  if (bytes.byteLength < 12) throw new Error('image');
  if (file.type === 'image/jpeg') {
    if (bytes.getUint16(0) !== 0xffd8 || bytes.getUint8(2) !== 0xff) throw new Error('image');
    return;
  }
  if (file.type === 'image/webp') {
    if (bytes.getUint32(0) !== 0x52494646 || bytes.getUint32(8) !== 0x57454250 || bytes.byteLength < 21 ||
        (bytes.getUint32(12) === 0x56503858 && (bytes.getUint8(20) & 2))) throw new Error('image');
    return;
  }
  if (bytes.getUint32(0) !== 0x89504e47 || bytes.getUint32(4) !== 0x0d0a1a0a) throw new Error('image');
  // APNG's animation control chunk precedes the first image data chunk.
  for (let offset = 8; offset + 12 <= bytes.byteLength;) {
    const size = bytes.getUint32(offset);
    const type = bytes.getUint32(offset + 4);
    if (offset + 12 + size > bytes.byteLength || type === 0x6163544c) throw new Error('image');
    if (type === 0x49444154) return;
    offset += size + 12;
  }
  throw new Error('image');
}

export function photoScale(width: number, height: number, edge: number) {
  if (width <= 0 || height <= 0 || width * height > maxPhotoPixels) throw new Error('image');
  const ratio = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

export async function preparePhoto(file: File, cloud: boolean) {
  await checkPhotoSource(file);
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = bitmap;
    const size = photoScale(width, height, maxPhotoEdge);
    if (!cloud || file.size <= cloudPhotoBytes) return file;

    const canvas = document.createElement('canvas');
    // Some browsers export PNG when WebP encoding is unavailable. Keep transparency
    // and bound the payload even for incompressible RGBA images.
    for (const target of [size, photoScale(width, height, 1280), photoScale(width, height, 960)]) {
      canvas.width = target.width;
      canvas.height = target.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('image');
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, target.width, target.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.94));
      if (blob && blob.size > 0 && blob.size <= cloudPhotoBytes && photoTypes.includes(blob.type)) {
        return new File([blob], 'photo.' + blob.type.slice(6), { type: blob.type });
      }
    }
    throw new Error('image');
  } finally { bitmap.close(); }
}
