import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Collection } from '@aidenlive/scape-core';
import { Page } from '../App';
import { Icon } from '../components/Icon';
import { Artwork, Empty, MenuButton, useConfirm } from '../components/ui';
import { TrackList } from '../components/library';
import { store, useSession, useStore } from '../lib/store';
import { createCollection, removeFromCollection, reorder, trash, updateCollection } from '../lib/mutate';
import { playTracks } from '../lib/playback';
import { pickFile, uploadArtwork } from '../lib/images';
import { engine } from '../audio/engine';
import { toast, errorMessage } from '../lib/toast';
import { plural } from '../lib/format';

export function CollectionsScreen({ kind }: { kind: Collection['kind'] }) {
  const me = useSession().user!;
  const navigate = useNavigate();
  const list = useStore(() => [...store.table('collections').values()].filter((c) => !c.deletedAt && c.ownerId === me.id && c.kind === kind).sort((a, b) => b.updatedAt - a.updatedAt), [kind]);
  return (
    <Page title={kind === 'playlist' ? 'Playlists' : 'Collections'} actions={<button className="btn btn-primary" onClick={async () => { const c = await createCollection('', kind); navigate(`/collection/${c.id}?rename=1`); }}><Icon name="plus" size={18} />New {kind}</button>}>
      {!list.length ? <Empty icon={kind === 'playlist' ? 'playlist' : 'stack'} title={`No ${kind}s yet`} body="Sequence tracks from any project — a tracklist draft, a set for a listening session, a pitch to send." /> : (
        <div className="grid">{list.map((c) => (
          <Link key={c.id} to={`/collection/${c.id}`} className="card">
            <Artwork blobId={c.artworkBlobId} seed={c.id} color={c.color} />
            <div><div className="card-title ellipsis">{c.title}</div><div className="card-sub">{plural(itemCount(c.id), 'track')}</div></div>
          </Link>
        ))}</div>
      )}
    </Page>
  );
}

function itemCount(id: string) {
  return [...store.table('collectionItems').values()].filter((i) => i.collectionId === id && !i.deletedAt).length;
}

export function CollectionScreen() {
  const { id = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const c = useStore(() => store.get('collections', id), [id]);
  const items = useStore(() => [...store.table('collectionItems').values()].filter((i) => i.collectionId === id && !i.deletedAt).sort((a, b) => a.position - b.position), [id]);
  const tracks = useStore(() => items.map((i) => store.get('tracks', i.trackId)).filter((t): t is NonNullable<typeof t> => !!t && !t.deletedAt), [items]);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (search.get('rename') && titleRef.current) { titleRef.current.focus(); document.getSelection()?.selectAllChildren(titleRef.current); search.delete('rename'); setSearch(search, { replace: true }); }
  }, [search, setSearch]);
  if (!c || c.deletedAt) return <Page><Empty title="Not found" body="This collection was deleted." action={<Link className="btn" to="/collections">Collections</Link>} /></Page>;
  const ctx = { type: 'collection', id: c.id, title: c.title };
  const itemFor = (trackId: string) => items.find((i) => i.trackId === trackId);
  return (
    <Page>
      <header className="hero">
        <div className="hero-art">
          <Artwork blobId={c.artworkBlobId} seed={c.id} color={c.color} />
          <button className="hero-art-edit btn btn-sm" onClick={async () => { const f = await pickFile('image/*'); if (f) { try { await updateCollection(c.id, { artworkBlobId: await uploadArtwork(f) }); } catch (e) { toast(errorMessage(e), { tone: 'error' }); } } }}><Icon name="image" size={16} />Artwork</button>
        </div>
        <div className="hero-meta">
          <span className="eyebrow">{c.kind === 'playlist' ? 'Playlist' : 'Collection'} · {plural(tracks.length, 'track')}</span>
          <h1 ref={titleRef} className="hero-title" contentEditable suppressContentEditableWarning spellCheck={false} aria-label="Title"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLElement).blur(); } }}
            onBlur={(e) => { const t = e.currentTarget.textContent?.trim(); if (t && t !== c.title) void updateCollection(c.id, { title: t }); else e.currentTarget.textContent = c.title; }}>{c.title}</h1>
          <textarea className="input-bare muted" rows={2} defaultValue={c.description} placeholder="Add a description" aria-label="Description" onBlur={(e) => e.target.value !== c.description && void updateCollection(c.id, { description: e.target.value })} style={{ resize: 'none' }} />
          <div className="hero-actions collapse">
            <button className="play-btn accent xl" disabled={!tracks.length} aria-label="Play" onClick={() => void playTracks(tracks.map((t) => t.id), tracks[0].id, ctx, itemFor(tracks[0].id)?.versionId ?? undefined)}><Icon name="play" size={24} /></button>
            <button className="icon-btn lg" aria-label="Shuffle" disabled={!tracks.length} onClick={() => { engine.setShuffle(true); void playTracks(tracks.map((t) => t.id), tracks[0].id, ctx); }}><Icon name="shuffle" /></button>
            <button className="btn" onClick={() => window.dispatchEvent(new CustomEvent('scape:share', { detail: { targetType: 'collection', targetId: c.id } }))}><Icon name="share" size={18} /><span className="btn-label">Share</span></button>
            <MenuButton label="More" className="icon-btn lg" items={[
              { label: c.kind === 'playlist' ? 'Convert to collection' : 'Convert to playlist', icon: 'stack', onSelect: () => void updateCollection(c.id, { kind: c.kind === 'playlist' ? 'collection' : 'playlist' }) },
              { label: 'Delete', icon: 'trash', danger: true, onSelect: async () => { if (await confirm({ title: `Delete “${c.title}”?`, body: 'The tracks themselves are not affected.', confirm: 'Delete', danger: true })) { await trash('collections', c.id); navigate(c.kind === 'playlist' ? '/playlists' : '/collections'); } } },
            ]} />
          </div>
        </div>
      </header>
      <TrackList
        tracks={tracks} context={ctx} reorderable showProject
        onReorder={(ids) => void reorder('collectionItems', ids.map((tid) => itemFor(tid)!.id))}
        extraMenu={(t) => [{ label: `Remove from ${c.kind}`, icon: 'minus', onSelect: () => { const it = itemFor(t.id); if (it) void removeFromCollection(it.id); } }]}
        emptyState={<Empty icon="playlist" title="Empty for now" body="Add tracks from any track menu → Add to…, or drag tracks onto this collection in the sidebar." />}
      />
    </Page>
  );
}
