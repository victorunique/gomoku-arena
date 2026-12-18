import './ui/styles/tokens.css';
import './ui/styles/layout.css';
import './ui/styles/components.css';

import { createAppController } from './app/controller';
import { createBrowserLocks } from './platform/locks';
import { createWebAudioSound } from './platform/sound';
import { bindLifecycleEvents } from './platform/visibility';
import { AppShell } from './ui/AppShell';
import { WorkerEngineClient } from './worker/client';

export const BUILD_ID = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function randomSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] ?? 20261218;
  }
  return (Date.now() ^ 0x9e3779b9) >>> 0;
}

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

async function boot(): Promise<void> {
  const mount = document.getElementById('app');
  if (mount === null) return;
  const ctrl = createAppController({
    storage: safeLocalStorage(),
    locks: createBrowserLocks(),
    engine: new WorkerEngineClient(),
    sound: createWebAudioSound(),
    idGen: randomId,
    seedGen: randomSeed,
    now: () => performance.now(),
  });
  await ctrl.init();
  new AppShell(mount, ctrl);
  bindLifecycleEvents({
    onHidden: () => ctrl.handleHidden(),
    onVisible: () => ctrl.handleVisible(),
    onStorageChanged: (key) => ctrl.handleStorageEvent(key),
  });
}

void boot().catch(() => {
  const mount = document.getElementById('app');
  if (mount === null) return;
  mount.innerHTML =
    '<main class="boot-shell"><h1>Gomoku Arena</h1><p>The game could not start. Try reloading or updating your browser.</p></main>';
});
