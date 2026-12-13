import { randomUUID } from "node:crypto";
import type {
  FilesystemHandle,
  FilesystemLocation,
  FilesystemOpenMode,
  FilesystemSource,
} from "@edenapp/types";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Latch from "effect/Latch";
import * as Scope from "effect/Scope";
import { scopedEvent } from "../../core/events/scoped";
import type {
  EffectivePrincipal,
  ExecutionContext,
} from "../../core/execution/context";

import {
  type FilesystemFileError,
  FilesystemHandleRejected,
  handleRejection,
} from "./errors";
import type { NativeFile } from "./native-io";

export interface OpenedFilesystemFile {
  use<A, E>(
    operation: (file: NativeFile) => Effect.Effect<A, E>,
  ): Effect.Effect<A, E | FilesystemFileError>;
}

interface HandleOwner {
  appId: string;
  sessionId?: string;
  principalKind: EffectivePrincipal["kind"];
  username?: string;
  webContentsId?: number;
}

/** An open handle as its owner sees it. */
export interface FileHandleInfo {
  handleId: string;
  appId: string;
  mode: FilesystemOpenMode;
  /** The location the handle was opened from. */
  location: FilesystemLocation;
}

interface HandleEntry {
  owner?: HandleOwner;
  mode: FilesystemOpenMode;
  location: FilesystemLocation;
  retained: boolean;
  scope: Scope.Closeable;
  file?: OpenedFilesystemFile;
  closed: Deferred.Deferred<void>;
  idle: Latch.Latch;
  active: number;
  closing: boolean;
}

/** Owns descriptors and volume leases in a scope for each admitted file. */
export const createFileHandles = Effect.fn(function* (
  execution: ExecutionContext,
  openFile: (
    location: FilesystemLocation,
    mode: FilesystemOpenMode,
    retained: boolean,
  ) => Effect.Effect<OpenedFilesystemFile, FilesystemFileError, Scope.Scope>,
) {
  const handles = new Map<string, HandleEntry>();
  /** Emits when a retained handle begins to close and stops admitting reads. */
  const closed = yield* scopedEvent<{ handleId: string }>();
  let retained = 0;
  let disposed = false;

  // Include opening and closing handles until their scopes have actually closed.
  function admit(
    location: FilesystemLocation,
    mode: FilesystemOpenMode,
    owner?: HandleOwner,
  ): [string, HandleEntry] {
    if (disposed)
      throw new FilesystemHandleRejected({
        message: "Filesystem handles are closed",
      });
    if (owner && retained >= 1024)
      throw new FilesystemHandleRejected({
        message: "Too many open filesystem handles",
      });
    const id = randomUUID();
    const entry: HandleEntry = {
      owner,
      mode,
      location: { volume: location.volume, path: location.path },
      retained: owner !== undefined,
      scope: Scope.makeUnsafe(),
      closed: Deferred.makeUnsafe(),
      idle: Latch.makeUnsafe(),
      active: 1,
      closing: false,
    };
    handles.set(id, entry);
    if (entry.retained) retained++;
    return [id, entry];
  }

  function releaseUse(entry: HandleEntry) {
    return Effect.sync(() => {
      if (--entry.active === 0) entry.idle.openUnsafe();
    });
  }

  const open = Effect.fn(function* (
    location: FilesystemLocation,
    mode: FilesystemOpenMode = "read",
  ): Effect.fn.Return<FilesystemHandle, FilesystemFileError> {
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const [id, entry] = yield* Effect.try({
          try: () => admit(location, mode, requireCaller()),
          catch: handleRejection,
        });
        return yield* restore(
          Scope.provide(openFile(location, mode, true), entry.scope).pipe(
            Effect.flatMap((file) => {
              entry.file = file;
              return entry.closing
                ? Effect.fail(
                    new FilesystemHandleRejected({
                      message: "Filesystem handle owner has closed",
                    }),
                  )
                : Effect.succeed({ handleId: id });
            }),
          ),
        ).pipe(
          Effect.ensuring(releaseUse(entry)),
          Effect.onExit((exit) =>
            Exit.isFailure(exit) ? closeEntry(id, entry) : Effect.void,
          ),
        );
      }),
    );
  });

  function use<A, E>(
    source: FilesystemSource,
    operation: (file: NativeFile) => Effect.Effect<A, E>,
  ): Effect.Effect<A, E | FilesystemFileError> {
    return Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        if (!("handleId" in source)) {
          const [id, entry] = yield* Effect.try({
            try: () => admit(source, "read"),
            catch: handleRejection,
          });
          return yield* restore(
            Scope.provide(
              Effect.flatMap(openFile(source, "read", false), (opened) =>
                opened.use(operation),
              ),
              entry.scope,
            ),
          ).pipe(
            Effect.ensuring(
              Effect.andThen(releaseUse(entry), closeEntry(id, entry)),
            ),
          );
        }
        return yield* restore(
          useRetained(() => requireHandle(source), operation),
        );
      }),
    );
  }

  /** Run one operation on a retained handle that `resolve` admits. */
  function useRetained<A, E>(
    resolve: () => { entry: HandleEntry; file: OpenedFilesystemFile },
    operation: (file: NativeFile) => Effect.Effect<A, E>,
  ): Effect.Effect<A, E | FilesystemFileError> {
    return Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const { entry, file } = yield* Effect.try({
          try: () => {
            if (disposed)
              throw new FilesystemHandleRejected({
                message: "Filesystem handles are closed",
              });
            const handle = resolve();
            handle.entry.active++;
            handle.entry.idle.closeUnsafe();
            return handle;
          },
          catch: handleRejection,
        });
        return yield* restore(file.use(operation)).pipe(
          Effect.ensuring(releaseUse(entry)),
        );
      }),
    );
  }

  /**
   * Use a retained handle on behalf of its owner, outside a caller context.
   * The caller must already hold a capability that the owner granted.
   */
  function useOwned<A, E>(
    handleId: string,
    operation: (file: NativeFile) => Effect.Effect<A, E>,
  ): Effect.Effect<A, E | FilesystemFileError> {
    return useRetained(() => requireOpen(handleId), operation);
  }

  /** Describe a handle that the current caller can use. */
  function inspect(handle: FilesystemHandle): FileHandleInfo {
    const { entry, owner } = requireHandle(handle);
    return {
      handleId: handle.handleId,
      appId: owner.appId,
      mode: entry.mode,
      location: { ...entry.location },
    };
  }

  const close = (handle: FilesystemHandle) =>
    Effect.flatMap(
      Effect.try({ try: () => requireHandle(handle), catch: handleRejection }),
      ({ entry }) => closeEntry(handle.handleId, entry),
    );

  function closeOwner(owner: {
    appId?: string;
    webContentsId?: number;
    sessionId?: string;
  }) {
    return Effect.suspend(() => {
      const entries = [...handles].filter(
        ([, entry]) =>
          entry.retained &&
          (owner.appId === undefined || entry.owner?.appId === owner.appId) &&
          (owner.sessionId === undefined ||
            entry.owner?.sessionId === owner.sessionId) &&
          (owner.webContentsId === undefined ||
            entry.owner?.webContentsId === owner.webContentsId),
      );
      // Revoke every selected handle before waiting for any native I/O.
      const closing = entries.map(([id, entry]) => beginClose(id, entry));
      return Effect.forEach(closing, (work) => work, {
        concurrency: "unbounded",
        discard: true,
      });
    }).pipe(Effect.uninterruptible);
  }

  function dispose() {
    return Effect.suspend(() => {
      disposed = true;
      return Effect.forEach(
        [...handles],
        ([id, entry]) => closeEntry(id, entry),
        { concurrency: "unbounded", discard: true },
      );
    }).pipe(Effect.uninterruptible);
  }

  function closeEntry(id: string, entry: HandleEntry): Effect.Effect<void> {
    return Effect.suspend(() => beginClose(id, entry)).pipe(
      Effect.uninterruptible,
    );
  }

  function beginClose(id: string, entry: HandleEntry): Effect.Effect<void> {
    if (entry.closing) return Deferred.await(entry.closed);
    entry.closing = true;
    if (entry.retained) closed.emit({ handleId: id });
    return Deferred.into(
      Effect.andThen(
        entry.idle.await,
        Scope.close(entry.scope, Exit.void),
      ).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            handles.delete(id);
            if (entry.retained) retained--;
          }),
        ),
      ),
      entry.closed,
    ).pipe(
      Effect.andThen(Deferred.await(entry.closed)),
      Effect.uninterruptible,
    );
  }

  function requireCaller(): HandleOwner {
    const caller = execution.get();
    if (!caller?.appId || !caller.principal)
      throw new FilesystemHandleRejected({
        message: "Caller has no filesystem app authority",
      });
    return {
      appId: caller.appId,
      sessionId: caller.sessionId,
      principalKind: caller.principal.kind,
      username:
        caller.principal.kind === "user"
          ? caller.principal.profile.username
          : undefined,
      webContentsId: caller.webContentsId,
    };
  }

  function requireOpen(
    handleId: string,
    admits: (owner: HandleOwner) => boolean = () => true,
  ) {
    const entry = handles.get(handleId);
    const file = entry?.file;
    const owner = entry?.retained && !entry.closing ? entry.owner : undefined;
    if (!entry || !file || !owner || !admits(owner))
      throw new FilesystemHandleRejected({
        handleId,
        message: "Filesystem handle is unavailable to this caller",
      });
    return { entry, file, owner };
  }

  function requireHandle(handle: FilesystemHandle) {
    const caller = requireCaller();
    return requireOpen(
      handle.handleId,
      (owner) =>
        caller.appId === owner.appId &&
        caller.sessionId === owner.sessionId &&
        caller.principalKind === owner.principalKind &&
        caller.username === owner.username,
    );
  }
  yield* Effect.addFinalizer(dispose);
  return {
    open,
    use,
    useOwned,
    inspect,
    close,
    closeOwner,
    dispose,
    closed,
  };
});
