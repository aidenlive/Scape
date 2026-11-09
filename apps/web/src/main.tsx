import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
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
