export type VisibilityCallbacks = {
  readonly onHidden: () => void;
  readonly onVisible: () => void;
  readonly onStorageChanged: (key: string | null) => void;
};

export function bindLifecycleEvents(callbacks: VisibilityCallbacks): () => void {
  const controller = new AbortController();
  const { signal } = controller;

  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') callbacks.onHidden();
      else callbacks.onVisible();
    },
    { signal },
  );

  window.addEventListener(
    'pageshow',
    (event) => {
      if (event.persisted) callbacks.onVisible();
    },
    { signal },
  );

  window.addEventListener(
    'storage',
    (event) => {
      callbacks.onStorageChanged(event.key);
    },
    { signal },
  );

  return () => controller.abort();
}
