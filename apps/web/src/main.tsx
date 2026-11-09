import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
import './styles/studio.css';
import { App } from './App';
import { boot } from './lib/session';
import { registerServiceWorker } from './lib/inbox';
import { toast } from './lib/toast';
import { applyUpdate } from './lib/inbox';

void boot();
registerServiceWorker(() => toast('A new version of Scape is ready.', { duration: 0, action: { label: 'Reload', run: applyUpdate } }));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
