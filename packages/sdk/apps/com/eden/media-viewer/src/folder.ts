import * as eden from "@edenapp/client";
import type { FilesystemChangeKind, FilesystemLocation } from "@edenapp/types";
import { type Accessor, createSignal } from "solid-js";
import {
  getFileName,
  getParentPath,
  insertName,
  joinPath,
  listMediaFiles,
  retainSkipped,
  visibleNames,
} from "./media";

export interface Folder {
  volume: string;
  path: string;
  /** Media files in natural order. Entries not yet checked are included. */
  names: string[];
}

/** Number of folder entries checked at the same time. */
const STAT_BATCH = 16;
/** Wait for a burst of changes to settle before listing the folder again. */
const RELIST_DELAY_MS = 150;

const folderKey = (volume: string, path: string) =>
  JSON.stringify([volume, path]);

/**
 * Lists and watches the folder of the shown file. A listing is available at
 * once from file names; entries are then checked in the background, and
 * directories that look like media files are removed.
 */
export function createFolderListing(options: {
  /** Name of the shown file, which the listing always keeps. */
  currentName: Accessor<string | undefined>;
}) {
  const [folder, setFolder] = createSignal<Folder>();
  // Whether each checked entry of the listed folder is a file.
  let isFile = new Map<string, boolean>();
  // Entries that could not be opened, or that were moved to Trash.
  let skipped = new Set<string>();
  let listedKey = "";
  let listVersion = 0;
  let relistTimer: number | undefined;
  let watch: {
    key: string;
    id?: string;
    request: number;
    folder?: { volume: string; path: string };
  } = {
    key: "",
    request: 0,
  };
  let disposed = false;

  const visible = (names: string[]) => visibleNames(names, isFile, skipped);
  const isListed = (location: FilesystemLocation) => {
    const listed = folder();
    return (
      listed !== undefined &&
      listed.volume === location.volume &&
      listed.path === getParentPath(location.path)
    );
  };
  /** Leaves an entry out of the listing until the folder changes. */
  const skip = (location: FilesystemLocation) => {
    const listed = folder();
    if (!listed || !isListed(location)) return;
    const name = getFileName(location.path);
    skipped.add(name);
    setFolder({ ...listed, names: visible(listed.names) });
  };

  const stopWatch = async () => {
    const id = watch.id;
    watch = { key: "", request: watch.request + 1 };
    if (id) await eden.fs.unwatch(id).catch(() => undefined);
  };

  const startWatch = async (volume: string, path: string) => {
    const key = folderKey(volume, path);
    if (watch.key === key) return;
    await stopWatch();
    const request = watch.request + 1;
    watch = { key, request };
    try {
      const { watchId } = await eden.fs.watch({ volume, path });
      if (disposed || watch.request !== request) {
        await eden.fs.unwatch(watchId).catch(() => undefined);
        return;
      }
      watch = { key, id: watchId, request, folder: { volume, path } };
    } catch (error) {
      console.warn("Failed to watch media folder", error);
      // Try again at the next listing of the folder.
      if (watch.request === request) watch = { key: "", request };
    }
  };

  /** Checks unchecked entries and drops those that are not files. */
  const verify = async (
    volume: string,
    path: string,
    names: string[],
    version: number,
  ) => {
    const unknown = names.filter((name) => !isFile.has(name));
    const gone = new Set<string>();
    for (let index = 0; index < unknown.length; index += STAT_BATCH) {
      await Promise.all(
        unknown.slice(index, index + STAT_BATCH).map(async (name) => {
          try {
            const stats = await eden.fs.stat({
              volume,
              path: joinPath(path, name),
            });
            isFile.set(name, stats.isFile);
          } catch {
            gone.add(name);
          }
        }),
      );
      if (version !== listVersion) return;
      setFolder({
        volume,
        path,
        names: visible(names).filter((name) => !gone.has(name)),
      });
    }
  };

  const list = async (volume: string, path: string) => {
    const version = ++listVersion;
    const key = folderKey(volume, path);
    if (key !== listedKey) {
      // A pending change of the previous folder no longer applies.
      window.clearTimeout(relistTimer);
      listedKey = key;
      isFile = new Map();
      skipped = new Set();
      setFolder(undefined);
    }
    // Watch before reading, so a change during the read is not missed.
    await startWatch(volume, path);
    if (disposed || version !== listVersion) return;
    let names: string[];
    try {
      names = listMediaFiles(
        await eden.fs.readdir({ volume, path }),
        options.currentName(),
      );
    } catch (error) {
      console.warn("Failed to list media folder", error);
      const current = options.currentName();
      names = current ? [current] : [];
    }
    if (disposed || version !== listVersion) return;
    // A skipped entry that was removed is listed again if it comes back.
    skipped = retainSkipped(skipped, names);
    setFolder({ volume, path, names: visible(names) });
    await verify(volume, path, names, version);
  };

  const handleChanged = (event: {
    watchId: string;
    kind: FilesystemChangeKind;
  }) => {
    if (!watch.id || event.watchId !== watch.id) return;
    // The watched folder, which may still be listing for the first time.
    const listed = watch.folder;
    if (!listed) return;
    if (event.kind === "volume-removed") {
      void stopWatch();
      return;
    }
    window.clearTimeout(relistTimer);
    if (event.kind === "watch-error") {
      // Changes can be missed until the folder is watched again.
      void stopWatch().then(() => list(listed.volume, listed.path));
      return;
    }
    const key = watch.key;
    relistTimer = window.setTimeout(() => {
      if (watch.key === key) void list(listed.volume, listed.path);
    }, RELIST_DELAY_MS);
  };
  void eden.fs.subscribe("changed", handleChanged);

  return {
    folder,
    /** Lists the folder of a file and watches it for changes. */
    load: (location: FilesystemLocation) =>
      list(location.volume, getParentPath(location.path)),
    /** Whether the listing belongs to the folder of `location`. */
    contains: (listed: Folder | undefined, location: FilesystemLocation) =>
      listed !== undefined &&
      listed.volume === location.volume &&
      listed.path === getParentPath(location.path),
    /** Checks an entry before it opens, and drops it if it is not a file. */
    ensureFile: async (location: FilesystemLocation) => {
      const name = getFileName(location.path);
      if (!isFile.has(name)) {
        try {
          const stats = await eden.fs.stat(location);
          isFile.set(name, stats.isFile);
        } catch {
          // A removed entry is dropped like a non-file entry.
        }
      }
      if (isFile.get(name) === true) return true;
      skip(location);
      return false;
    },
    /** Removes an entry that could not be opened, or that was trashed. */
    forget: skip,
    /** Adds an opened entry, for example a hidden file, to the listing. */
    include: (location: FilesystemLocation) => {
      const listed = folder();
      if (!listed || !isListed(location)) return;
      const name = getFileName(location.path);
      skipped.delete(name);
      isFile.set(name, true);
      if (!listed.names.includes(name))
        setFolder({ ...listed, names: insertName(listed.names, name) });
    },
    dispose: () => {
      disposed = true;
      window.clearTimeout(relistTimer);
      void eden.fs.unsubscribe("changed", handleChanged);
      void stopWatch();
    },
  };
}
