import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { setPwaState, setUpdateGuard, setUpdateHandler } from './ui/pwa';
import { hasUnsavedInk, loadToolSettings } from './ink';
import './ui/theme.css';

// Service worker: prompt-for-update only. Never reloads by itself (the learner may be writing).
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    setPwaState({ needRefresh: true });
  },
  onOfflineReady() {
    setPwaState({ offlineReady: true });
  },
  onRegisteredSW(_url, reg) {
    setPwaState({ registered: true });
    if (reg?.active && navigator.serviceWorker?.controller) setPwaState({ offlineReady: true });
  },
  onRegisterError(e) {
    setPwaState({ error: e instanceof Error ? e.message : String(e) });
  },
});
setUpdateHandler(() => updateSW(true));
// Never apply an update while handwriting is still being saved.
setUpdateGuard(() => !hasUnsavedInk());
void loadToolSettings();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
