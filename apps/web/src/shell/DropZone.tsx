import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ACCEPT_AUDIO, isAudioFilename } from '@aidenlive/scape-core';
import { Icon } from '../components/Icon';
import { importFiles } from '../lib/uploads';
import { toast } from '../lib/toast';
import { store } from '../lib/store';

/**
 * Global drag & drop + the hidden file input every "Upload" button uses.
 * Dropping on a project page adds to that project (matching versions by
 * title); dropping on a track page adds a new version; folders dropped
 * anywhere else become new projects named after the folder.
 */
export function DropZone() {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const location = useLocation();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);

  const target = () => {
    const m = /^\/(project|track)\/([^/]+)/.exec(location.pathname);
    if (m?.[1] === 'project' && store.get('projects', m[2])) return { projectId: m[2] };
    if (m?.[1] === 'track' && store.get('tracks', m[2])) return { trackId: m[2] };
    const v = new URLSearchParams(location.search).get('trackId');
    return v ? { trackId: v } : {};
  };

  const handle = async (files: File[], folders?: Map<string, File[]>) => {
    if (!files.length) return;
    const t = target();
    if (!t.projectId && !t.trackId && folders && folders.size) {
      let last = '';
      for (const [name, list] of folders) last = (await importFiles(list, { newProjectTitle: name })).projectId;
      const loose = files.filter((f) => ![...folders.values()].some((l) => l.includes(f)));
      if (loose.length) last = (await importFiles(loose)).projectId;
      if (last) navigate(`/project/${last}`);
      return;
    }
    const r = await importFiles(files, t);
    if (r.trackIds.length) toast(`Importing ${files.length} file${files.length > 1 ? 's' : ''}`, { tone: 'success' });
    if (!t.projectId && !t.trackId && r.projectId) navigate(`/project/${r.projectId}`);
  };

  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current++; setActive(true); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setActive(false); };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setActive(false);
      const { files, folders } = await collect(e.dataTransfer!);
      await handle(files, folders);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  });

  // Paste audio files from the clipboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => isAudioFilename(f.name) || f.type.startsWith('audio/'));
      if (files.length) { e.preventDefault(); void handle(files); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  useEffect(() => {
    const onVersion = (e: Event) => {
      const { trackId } = (e as CustomEvent).detail;
      const i = input.current!;
      i.dataset.trackId = trackId;
      i.click();
    };
    window.addEventListener('scape:upload-version', onVersion);
    return () => window.removeEventListener('scape:upload-version', onVersion);
  }, []);

  const t = target();
  const label = t.trackId ? `Drop to add a new version of “${store.get('tracks', t.trackId)?.title}”` : t.projectId ? `Drop to add to “${store.get('projects', t.projectId)?.title}”` : 'Drop audio or folders to create a project';

  return (
    <>
      <input
        id="global-upload" ref={input} type="file" multiple accept={ACCEPT_AUDIO} hidden
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          const trackId = e.target.dataset.trackId;
          delete e.target.dataset.trackId;
          e.target.value = '';
          if (trackId) { await importFiles(files.slice(0, 1), { trackId }); toast('Uploading new version', { tone: 'success' }); return; }
          await handle(files);
        }}
      />
      {active && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="box">
            <Icon name="upload" size={32} />
            <div className="display display-s">{label}</div>
            <div className="faint">WAV · AIFF · FLAC · ALAC · MP3 · AAC · Ogg · Opus — originals are kept bit-for-bit.</div>
          </div>
        </div>
      )}
    </>
  );
}

/** Walk dropped items, expanding directories (one project per top-level folder). */
async function collect(dt: DataTransfer): Promise<{ files: File[]; folders: Map<string, File[]> }> {
  const files: File[] = [];
  const folders = new Map<string, File[]>();
  const entries = [...dt.items].map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[];
  if (!entries.length) return { files: [...dt.files], folders };
  const readFile = (e: FileSystemFileEntry) => new Promise<File>((res, rej) => e.file(res, rej));
  const readDir = (d: FileSystemDirectoryEntry) => new Promise<FileSystemEntry[]>((res) => {
    const reader = d.createReader();
    const all: FileSystemEntry[] = [];
    const next = () => reader.readEntries((batch) => { if (!batch.length) res(all); else { all.push(...batch); next(); } }, () => res(all));
    next();
  });
  const walk = async (e: FileSystemEntry, top: string | null) => {
    if (e.isFile) {
      const f = await readFile(e as FileSystemFileEntry);
      if (!isAudioFilename(f.name)) return;
      files.push(f);
      if (top) folders.set(top, [...(folders.get(top) ?? []), f]);
    } else if (e.isDirectory) {
      for (const c of await readDir(e as FileSystemDirectoryEntry)) await walk(c, top ?? e.name);
    }
  };
  for (const e of entries) await walk(e, null);
  return { files, folders };
}
