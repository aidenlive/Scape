import { uploadImage } from './api';
import { putImage } from './offline';

/** Resize to at most `max` px on the long edge and re-encode, preserving quality for covers. */
export async function prepareImage(file: Blob, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.5 * 1024 * 1024 && /jpe?g|webp/.test(file.type)) return file;
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, h);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}

/** Upload artwork and seed the local image cache so it shows instantly. */
export async function uploadArtwork(file: Blob): Promise<string> {
  const img = await prepareImage(file);
  const r = await uploadImage(img, 'artwork.jpg');
  await putImage(r.blobId, img);
  return r.blobId;
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.onchange = () => resolve(i.files?.[0] ?? null);
    i.addEventListener('cancel', () => resolve(null));
    i.click();
  });
}
