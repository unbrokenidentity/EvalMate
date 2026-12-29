export interface LocalStorageStore<T> {
  getSnapshot: () => T;
  subscribe: (listener: () => void) => () => void;
  set: (updater: T | ((prev: T) => T)) => void;
}

export function createLocalStorageStore<T>(
  storageKey: string,
  initialValue: T,
  parse: (raw: string) => T | null
): LocalStorageStore<T> {
  let current: T = initialValue;
  let loaded = false;
  const listeners = new Set<() => void>();
  let storageHandler: ((event: StorageEvent) => void) | null = null;

  function load(): void {
    if (loaded) return;
    loaded = true;
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = parse(raw);
      if (parsed !== null) current = parsed;
    } catch {
      current = initialValue;
    }
  }

  function emit(): void {
    for (const listener of listeners) listener();
  }

  function handleStorage(event: StorageEvent): void {
    if (event.key !== storageKey && event.key !== null) return;
    try {
      const raw = event.key === null ? window.localStorage.getItem(storageKey) : event.newValue;
      current = raw ? parse(raw) ?? initialValue : initialValue;
    } catch {
      current = initialValue;
    }
    emit();
  }

  function subscribe(listener: () => void): () => void {
    if (listeners.size === 0 && typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(storageKey);
        current = raw ? parse(raw) ?? initialValue : initialValue;
      } catch {
        current = initialValue;
      }
      loaded = true;
    } else {
      load();
    }
    listeners.add(listener);
    if (typeof window !== 'undefined' && !storageHandler) {
      storageHandler = handleStorage;
      window.addEventListener('storage', storageHandler);
    }
    return () => {
      listeners.delete(listener);
      if (typeof window !== 'undefined' && listeners.size === 0 && storageHandler) {
        window.removeEventListener('storage', storageHandler);
        storageHandler = null;
      }
    };
  }

  function getSnapshot(): T {
    load();
    return current;
  }

  function set(updater: T | ((prev: T) => T)): void {
    load();
    const next = typeof updater === 'function' ? (updater as (prev: T) => T)(current) : updater;
    if (next === current) return;
    current = next;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
      }
    }
    emit();
  }

  return { getSnapshot, subscribe, set };
}
