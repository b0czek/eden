import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  DEV,
  type JSX,
  onCleanup,
  type Setter,
  type Signal,
  untrack,
  useContext,
} from "solid-js";

/** Entries kept for views that are not shown. The oldest ones go first. */
const MAX_ENTRIES = 200;

export type PageStorageId = string | number;
/** A key, or a function that returns it when it can change. */
export type PageStorageKey = PageStorageId | Accessor<PageStorageId>;

interface Bucket {
  read(key: string): unknown;
  write(key: string, value: unknown): void;
  /** Marks a key as used by a mounted component until the owner is disposed. */
  claim(key: string): void;
}

const createBucket = (): Bucket => {
  const entries = new Map<string, unknown>();
  const claims = new Map<string, number>();
  return {
    read: (key) => entries.get(key),
    write(key, value) {
      entries.delete(key);
      entries.set(key, value);
      for (const oldest of entries.keys()) {
        if (entries.size <= MAX_ENTRIES) break;
        if (!claims.has(oldest)) entries.delete(oldest);
      }
    },
    claim(key) {
      claims.set(key, (claims.get(key) ?? 0) + 1);
      onCleanup(() => {
        const left = (claims.get(key) ?? 1) - 1;
        if (left > 0) claims.set(key, left);
        else claims.delete(key);
      });
      if (DEV) {
        // Wait until components that swap keys or places have settled.
        queueMicrotask(() => {
          if ((claims.get(key) ?? 0) > 1)
            console.warn(
              `PageStorage: ${key} is used by more than one mounted component. Give each its own key or PageStorageScope.`,
            );
        });
      }
    },
  };
};

const PageStorageContext = createContext<{
  bucket: Bucket;
  path: Accessor<readonly PageStorageId[]>;
}>();

const usePageStorage = () => {
  const context = useContext(PageStorageContext);
  if (!context)
    throw new Error(
      "rememberScroll, savedScrollTop, createRememberedSignal and PageStorageScope must be used inside PageStorage",
    );
  return context;
};

/**
 * Keeps the state of views that unmount below it, in memory, for as long as it
 * is mounted itself. Place it above whatever switches the views.
 */
export function PageStorage(props: { children: JSX.Element }) {
  return (
    <PageStorageContext.Provider
      value={{ bucket: createBucket(), path: () => [] }}
    >
      {props.children}
    </PageStorageContext.Provider>
  );
}

/** Adds an ID, such as a project or folder ID, to every key used below it. */
export function PageStorageScope(props: {
  id: PageStorageId;
  children: JSX.Element;
}) {
  const { bucket, path } = usePageStorage();
  return (
    <PageStorageContext.Provider
      value={{ bucket, path: () => [...path(), props.id] }}
    >
      {props.children}
    </PageStorageContext.Provider>
  );
}

/** Resolves a key against the scopes around the calling component. */
export const usePageStorageEntry = (
  kind: "scroll" | "value",
  key: PageStorageKey,
) => {
  const { bucket, path } = usePageStorage();
  const fullKey = createMemo(() =>
    JSON.stringify([kind, ...path(), typeof key === "function" ? key() : key]),
  );
  return { bucket, fullKey };
};

/**
 * A signal whose value survives unmounting, such as search text or a filter.
 * It starts from `initialValue` until a value was set under its key.
 */
export function createRememberedSignal<T>(
  key: PageStorageKey,
  initialValue: T,
): Signal<T> {
  const { bucket, fullKey } = usePageStorageEntry("value", key);
  createEffect(() => bucket.claim(fullKey()));
  // Another key is another value, so each key gets its own signal.
  const current = createMemo(() => {
    const saved = bucket.read(fullKey()) as { value: T } | undefined;
    return createSignal<T>(saved ? saved.value : initialValue);
  });
  const set = ((next) => {
    const value = untrack(current)[1](next as Parameters<Setter<T>>[0]);
    bucket.write(untrack(fullKey), { value });
    return value;
  }) as Setter<T>;
  return [() => current()[0](), set];
}
