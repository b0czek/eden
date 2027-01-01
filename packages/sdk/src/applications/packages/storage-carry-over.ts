import * as path from "node:path";
import { pathToFileURL } from "node:url";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { fromPromise } from "../../core/effects/io";
import { io } from "../../platform/filesystem/native-io";
import { log } from "../../platform/logging/logger";
import type {
  PlatformWebContents,
  WindowingPort,
} from "../../platform/ports/types";
import type { AppFrontends } from "./app-frontends";
import type { PackageCatalog } from "./catalog";

const MARKER_FILE = "app-storage-carried-over";
// An Electron build can withhold storage from `file:` pages with a fuse. Then no
// start can read the old entries, so there is nothing to carry over.
const READ_SHARED_STORAGE = `(() => {
  try {
    return Object.entries(localStorage);
  } catch (error) {
    if (error.name === "SecurityError") return [];
    throw error;
  }
})()`;
const TIME_LIMIT = Duration.seconds(20);

/**
 * Select the entries that belong to each app: those whose key starts with the
 * app's ID. The longest matching ID owns a key.
 */
export function entriesByApp(
  entries: ReadonlyArray<readonly [string, string]>,
  appIds: readonly string[],
): Map<string, Array<readonly [string, string]>> {
  const longestFirst = [...appIds].sort((a, b) => b.length - a.length);
  const owned = new Map<string, Array<readonly [string, string]>>();
  for (const entry of entries) {
    const [key] = entry;
    const owner = longestFirst.find(
      (appId) =>
        key.startsWith(appId) && !/^[a-z0-9-]/i.test(key.slice(appId.length)),
    );
    if (owner) owned.set(owner, [...(owned.get(owner) ?? []), entry]);
  }
  return owned;
}

/**
 * Local apps once shared the `localStorage` of `file://`. Copy the entries of
 * each installed app to its own origin, one time. The old entries stay, so an
 * earlier Eden version still finds them.
 */
export const carryOverAppStorage = Effect.fn(
  function* ({
    catalog,
    frontends,
    windows,
    systemDirectory,
    distPath,
  }: {
    catalog: PackageCatalog;
    frontends: AppFrontends;
    windows: WindowingPort;
    systemDirectory: string;
    distPath: string;
  }) {
    const marker = path.join(systemDirectory, MARKER_FILE);
    const done = yield* io.access(marker).pipe(
      Effect.as(true),
      Effect.catch(() => Effect.succeed(false)),
    );
    if (done) return;
    yield* Effect.gen(function* () {
      const contents = yield* acquireContents(windows);
      // A style sheet has the shared origin and runs no code.
      yield* fromPromise(() =>
        contents.loadURL(
          pathToFileURL(path.join(distPath, "edencss/eden-tokens.css")).href,
        ),
      );
      const entries =
        (yield* fromPromise(() =>
          contents.executeJavaScript<Array<[string, string]>>(
            READ_SHARED_STORAGE,
          ),
        )) ?? [];
      const appIds = catalog
        .allApps()
        .filter((app) => app.frontend?.entry)
        .map((app) => app.id);
      for (const [appId, owned] of entriesByApp(entries, appIds)) {
        yield* fromPromise(() =>
          frontends.load(contents, appId, "manifest.json"),
        );
        yield* fromPromise(() =>
          contents.executeJavaScript(
            `for (const [key, value] of ${JSON.stringify(owned)})
              if (localStorage.getItem(key) === null)
                localStorage.setItem(key, value);`,
          ),
        );
        log.info(`Carried over ${owned.length} stored values for ${appId}`);
      }
    }).pipe(Effect.scoped);
    yield* io.writeFileAtomic(marker, "");
  },
  (work) =>
    work.pipe(
      Effect.timeout(TIME_LIMIT),
      // Startup continues without the values, and the next start tries again.
      Effect.catch((error) =>
        Effect.sync(() =>
          log.error("Failed to carry over app storage:", error),
        ),
      ),
    ),
);

const acquireContents = (windows: WindowingPort) =>
  Effect.acquireRelease(
    Effect.sync((): PlatformWebContents => {
      const { webContents } = windows.createView({
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      return webContents;
    }),
    (contents) =>
      Effect.sync(() => {
        if (!contents.isDestroyed()) contents.close();
      }),
  );
