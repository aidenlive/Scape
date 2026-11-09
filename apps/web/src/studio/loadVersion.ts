import { localAudioData } from '../lib/offline';
import { streamUrlFor } from '../lib/playback';
import { store } from '../lib/store';
import { pendingFile } from '../lib/uploads';

/**
 * Fetch and decode a version's audio for editing. Prefers the offline copy,
 * then the untouched original; if the device cannot decode the original
 * (e.g. AIFF in Chromium), falls back to the server's lossless rendition.
 */
export async function decodeVersion(versionId: string, ctx: BaseAudioContext): Promise<AudioBuffer> {
  const v = store.get('versions', versionId);
  if (!v) throw new Error('That version is not in your library.');
  const tryDecode = async (data: ArrayBuffer | null) => {
    if (!data) return null;
    try { return await ctx.decodeAudioData(data); } catch { return null; }
  };
  if (!v.blobId) {
    const file = await pendingFile(versionId);
    const b = await tryDecode(file ? await file.arrayBuffer() : null);
    if (b) return b;
    throw new Error('This version is still uploading from another device.');
  }
  const local = await tryDecode(await localAudioData(v.blobId).catch(() => null));
  if (local) return local;
  if (!store.session().online) throw new Error('You are offline and this version is not downloaded.');
  for (const q of ['original', 'lossless'] as const) {
    const res = await fetch(await streamUrlFor(v.blobId, q));
    if (!res.ok) continue;
    const b = await tryDecode(await res.arrayBuffer());
    if (b) return b;
  }
  throw new Error('This audio format cannot be decoded on this device.');
}
