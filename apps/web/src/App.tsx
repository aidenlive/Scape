import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate, Navigate, useParams } from 'react-router-dom';
import { useSession } from './lib/store';
import { ConfirmProvider, Toasts } from './components/ui';
import { Sidebar } from './shell/Sidebar';
import { PlayerBar } from './shell/PlayerBar';
import { Dock } from './shell/Dock';
import { DropZone } from './shell/DropZone';
import { UploadTray } from './shell/UploadTray';
import { Palette } from './shell/Palette';
import { GlobalDialogs } from './shell/GlobalDialogs';
import { useShortcuts } from './shell/shortcuts';
import { NowPlaying } from './screens/NowPlaying';
import { AuthScreen } from './screens/Auth';
import { Home } from './screens/Home';
import { Library } from './screens/Library';
import { ProjectScreen } from './screens/Project';
import { TrackScreen } from './screens/Track';
import { CollectionsScreen, CollectionScreen } from './screens/Collections';
import { SharedScreen, InvitesScreen } from './screens/Shared';
import { ActivityScreen } from './screens/Activity';
import { SharesScreen } from './screens/Shares';
import { TrashScreen } from './screens/Trash';
import { SettingsScreen } from './screens/Settings';
import { ImportScreen } from './screens/Import';
import { SharePage } from './screens/SharePage';
import { Icon } from './components/Icon';
import { consumeLaunchFiles, installNativeFileOpen } from './lib/inbox';
import { importFiles } from './lib/uploads';
import { toast } from './lib/toast';

const StudioScreen = lazy(() => import('./studio/Studio').then((m) => ({ default: m.StudioScreen })));
const EditSuite = lazy(() => import('./screens/EditSuite').then((m) => ({ default: m.EditSuite })));

export function App() {
  return (
    <BrowserRouter>
      <ConfirmProvider>
        <Routes>
          <Route path="/s/:token" element={<SharePage />} />
          <Route path="*" element={<Authed />} />
        </Routes>
        <Toasts />
      </ConfirmProvider>
    </BrowserRouter>
  );
}

function Authed() {
  const s = useSession();
  if (s.status === 'loading') return <Splash />;
  if (s.status === 'signedOut') return <AuthScreen />;
  return <Shell />;
}

function Splash() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', height: '100dvh' }} aria-busy="true" aria-label="Loading Scape">
      <span className="brand-word" style={{ fontSize: 44, animation: 'pulse 1.6s ease-in-out infinite' }}>Scape</span>
    </div>
  );
}

function Shell() {
  const [navOpen, setNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [nowOpen, setNowOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);

  useShortcuts({
    openSearch: () => setPaletteOpen(true),
    toggleNowPlaying: () => setNowOpen((v) => !v),
    upload: () => document.getElementById('global-upload')?.click(),
  });

  // Close the narrow-layout navigation and reset scroll on route changes.
  useEffect(() => {
    setNavOpen(false);
    main.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  // Files handed to the app by the OS (file handlers, "Open in Scape").
  useEffect(() => {
    void consumeLaunchFiles().then(async (files) => {
      if (!files.length) return;
      const r = await importFiles(files);
      if (r.projectId) navigate(`/project/${r.projectId}`);
    });
    return installNativeFileOpen(async (files) => {
      const r = await importFiles(files);
      if (r.projectId) { toast(`Imported ${files.length} file${files.length > 1 ? 's' : ''}`, { tone: 'success' }); navigate(`/project/${r.projectId}`); }
    });
  }, [navigate]);

  return (
    <div className="app">
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <div className="titlebar-drag" data-tauri-drag-region aria-hidden="true" />
      {navOpen && <div className="sidebar-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />}
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} onSearch={() => setPaletteOpen(true)} />
      <main id="main" ref={main} className="main scroll" tabIndex={-1}>
        <Suspense fallback={<div className="page"><div className="spinner" /></div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/library" element={<Library />} />
            <Route path="/folder/:folderId" element={<Library />} />
            <Route path="/project/:id" element={<ProjectScreen />} />
            <Route path="/track/:id" element={<TrackScreen />} />
            <Route path="/collections" element={<CollectionsScreen kind="collection" />} />
            <Route path="/playlists" element={<CollectionsScreen kind="playlist" />} />
            <Route path="/collection/:id" element={<CollectionScreen />} />
            <Route path="/shared" element={<SharedScreen />} />
            <Route path="/invites" element={<InvitesScreen />} />
            <Route path="/activity" element={<ActivityScreen />} />
            <Route path="/shares" element={<SharesScreen />} />
            <Route path="/shares/:id" element={<SharesScreen />} />
            <Route path="/trash" element={<TrashScreen />} />
            <Route path="/settings" element={<SettingsScreen />} />
            <Route path="/settings/:section" element={<SettingsScreen />} />
            <Route path="/import" element={<ImportScreen />} />
            <Route path="/studio" element={<StudioScreen />} />
            <Route path="/studio/:sessionId" element={<StudioScreen />} />
            <Route path="/edit/:versionId" element={<EditSuite />} />
            <Route path="/now" element={<NowRoute onOpen={() => setNowOpen(true)} />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <PlayerBar onOpen={() => setNowOpen(true)} />
      <Dock onMenu={() => setNavOpen(true)} />
      <NowPlaying open={nowOpen} onClose={() => setNowOpen(false)} />
      <DropZone />
      <UploadTray />
      <Palette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <GlobalDialogs />
    </div>
  );
}

function NowRoute({ onOpen }: { onOpen: () => void }) {
  useEffect(() => { onOpen(); }, [onOpen]);
  return <Navigate to="/" replace />;
}

function NotFound() {
  return (
    <div className="page">
      <div className="empty">
        <Icon name="wave" size={28} />
        <h2>Nothing here</h2>
        <p>This page doesn’t exist, or it was moved to the trash.</p>
        <a className="btn" href="/">Back to Home</a>
      </div>
    </div>
  );
}

export function Page({ children, title, actions, eyebrow }: { children: ReactNode; title?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="page enter">
      {(title || actions) && (
        <header className="page-head">
          <div className="grow" style={{ minWidth: 200 }}>
            {eyebrow && <div className="eyebrow" style={{ marginBottom: 8 }}>{eyebrow}</div>}
            {title && <h1 className="display display-m">{title}</h1>}
          </div>
          {actions && <div className="row wrap">{actions}</div>}
        </header>
      )}
      {children}
    </div>
  );
}

export function useParam(name: string): string {
  return (useParams() as Record<string, string>)[name] ?? '';
}
