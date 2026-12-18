export const WRITE_LOCK_NAME = 'gomoku-arena:write';

export type LockProvider = {
  readonly request: <T>(name: string, fn: () => Promise<T> | T) => Promise<T>;
};

export function createInMemoryLocks(): LockProvider {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request: async <T>(name: string, fn: () => Promise<T> | T): Promise<T> => {
      const prev = queues.get(name) ?? Promise.resolve();
      let release!: () => void;
      const next = new Promise<void>((resolve) => {
        release = resolve;
      });
      queues.set(name, prev.then(() => next));
      await prev;
      try {
        return await fn();
      } finally {
        release();
      }
    },
  };
}

export function createBrowserLocks(): LockProvider | null {
  if (typeof navigator === 'undefined' || navigator.locks === undefined) {
    return null;
  }
  const locks = navigator.locks;
  return {
    request: async <T>(name: string, fn: () => Promise<T> | T): Promise<T> =>
      locks.request(name, { mode: 'exclusive' }, async () => await fn()),
  };
}
