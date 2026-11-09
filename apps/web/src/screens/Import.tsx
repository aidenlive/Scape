import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatBytes } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Empty } from '../components/ui';
import { consumeSharedFiles, consumeLaunchFiles } from '../lib/inbox';
import { importFiles } from '../lib/uploads';
import { store, useStore } from '../lib/store';

/** Landing page for files shared to Scape from the OS share sheet / file handlers. */
export function ImportScreen() {
  const [files, setFiles] = useState<File[] | null>(null);
  const [dest, setDest] = useState<string>('new');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const projects = useStore(() => [...store.table('projects').values()].filter((p) => !p.deletedAt && p.ownerId === store.session().user?.id).sort((a, b) => b.updatedAt - a.updatedAt));
  useEffect(() => { void Promise.all([consumeSharedFiles(), consumeLaunchFiles()]).then(([a, b]) => setFiles([...a, ...b])); }, []);
  if (files === null) return <Page><div className="spinner" /></Page>;
  if (!files.length) return <Page><Empty icon="inbox" title="Nothing to import" body="Share audio to Scape from another app, or drop files anywhere in Scape." action={<button className="btn btn-primary" onClick={() => document.getElementById('global-upload')?.click()}>Choose files</button>} /></Page>;
  return (
    <Page title="Import" eyebrow={`${files.length} file${files.length > 1 ? 's' : ''}`}>
      <div className="panel" style={{ marginBottom: 20 }}>
        {files.map((f, i) => <div key={i} className="list-row"><Icon name="wave" /><span className="grow ellipsis">{f.name}</span><span className="faint mono" style={{ fontSize: 12 }}>{formatBytes(f.size)}</span></div>)}
      </div>
      <div className="field" style={{ maxWidth: 420 }}>
        <label htmlFor="dest">Add to</label>
        <select id="dest" className="select" value={dest} onChange={(e) => setDest(e.target.value)}>
          <option value="new">A new project</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </div>
      <button className="btn btn-primary btn-lg" style={{ marginTop: 20 }} disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await importFiles(files, dest === 'new' ? {} : { projectId: dest });
        navigate(`/project/${r.projectId}`, { replace: true });
      }}><Icon name="upload" />Import</button>
    </Page>
  );
}
