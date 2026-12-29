import * as path from "node:path";
import type {
  InstalledPackageManifest,
  RuntimeAppManifest,
  RuntimeDlcManifest,
} from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { ExecutionContext } from "../../core/execution/context";
import { isPathWithin } from "../../platform/filesystem/lexical-path";
import type { FilesystemIoFailed } from "../../platform/filesystem/native-errors";
import { io } from "../../platform/filesystem/native-io";
import { log } from "../../platform/logging/logger";
import { AppsDirectory, DistPath } from "../../runtime/inputs";
import { DEFAULT_PACKAGE_ICON_DATA_URL } from "./default-icon";
import { PackageResourceError } from "./errors";
import { InstalledPackages } from "./installed";

export interface PackageCatalog {
  dlcDirectory: string;
  get: (packageId: string) => InstalledPackageManifest | undefined;
  has: (packageId: string) => boolean;
  all: () => InstalledPackageManifest[];
  getApp: (appId: string) => RuntimeAppManifest | undefined;
  hasApp: (appId: string) => boolean;
  allApps: () => RuntimeAppManifest[];
  prebuiltApps: () => RuntimeAppManifest[];
  installedApps: () => RuntimeAppManifest[];
  developmentApps: () => RuntimeAppManifest[];
  listApps: (options?: AppPackageListOptions) => RuntimeAppManifest[];
  getLaunchableApp: (appId: string) => RuntimeAppManifest | undefined;
  getDlc: (dlcId: string) => RuntimeDlcManifest | undefined;
  hasDlc: (dlcId: string) => boolean;
  allDlcs: () => RuntimeDlcManifest[];
  dlcsForHost: (hostAppId: string) => RuntimeDlcManifest[];
  getPath: (packageId: string) => string | undefined;
  getIcon: (packageId: string) => Effect.Effect<string | undefined>;
  /** Read an image inside the package as a data URL, or undefined if it cannot be read. */
  getImage: (
    packageId: string,
    relativePath: string,
  ) => Effect.Effect<string | undefined>;
  getSize: (packageId: string) => Effect.Effect<number | undefined>;
  /** Resolve an existing file, following links only inside the package. */
  resolveContainedPath: (
    packageId: string,
    relativePath: string,
  ) => Effect.Effect<string, PackageResourceError | FilesystemIoFailed>;
  resolveContainedDlcPath: (
    dlcId: string,
    relativePath: string,
  ) => Effect.Effect<string, PackageResourceError | FilesystemIoFailed>;
}

export const PackageCatalog = Context.Service<
  "eden/PackageCatalog",
  PackageCatalog
>("eden/PackageCatalog");

export interface AppPackageListOptions {
  showHidden?: boolean;
  showRestricted?: boolean;
}
export const PackageCatalogLive = Layer.effect(
  PackageCatalog,
  Effect.gen(function* () {
    const registry = yield* InstalledPackages;
    const executionContext = yield* ExecutionContext;
    const appsDirectory = yield* AppsDirectory;
    const distPath = yield* DistPath;
    const dlcDirectory = path.join(appsDirectory, ".dlcs");
    function get(packageId: string): InstalledPackageManifest | undefined {
      return registry.get(packageId);
    }
    function has(packageId: string): boolean {
      return get(packageId) !== undefined;
    }
    function all(): InstalledPackageManifest[] {
      return registry.all();
    }
    function getApp(appId: string): RuntimeAppManifest | undefined {
      return registry.getApp(appId);
    }
    function hasApp(appId: string): boolean {
      return getApp(appId) !== undefined;
    }
    function allApps(): RuntimeAppManifest[] {
      return all().filter(
        (manifest): manifest is RuntimeAppManifest => manifest.kind === "app",
      );
    }
    function prebuiltApps(): RuntimeAppManifest[] {
      return allApps().filter((app) => app.isPrebuilt);
    }
    function installedApps(): RuntimeAppManifest[] {
      return allApps().filter((app) => !app.isPrebuilt && !app.isDevelopment);
    }
    function developmentApps(): RuntimeAppManifest[] {
      return allApps().filter((app) => app.isDevelopment);
    }
    function listApps(
      options: AppPackageListOptions = {},
    ): RuntimeAppManifest[] {
      const { showHidden = false, showRestricted = false } = options;
      return allApps().filter((app) => {
        if (!showHidden) {
          const isHidden = app.hidden !== undefined ? app.hidden : app.overlay;
          if (isHidden || !app.frontend?.entry) return false;
        }
        return showRestricted || executionContext.canLaunchApp(app.id);
      });
    }
    function getLaunchableApp(appId: string): RuntimeAppManifest | undefined {
      const app = getApp(appId);
      return app && executionContext.canLaunchApp(appId) ? app : undefined;
    }
    function getDlc(dlcId: string): RuntimeDlcManifest | undefined {
      return registry.getDlc(dlcId);
    }
    function hasDlc(dlcId: string): boolean {
      return getDlc(dlcId) !== undefined;
    }
    function allDlcs(): RuntimeDlcManifest[] {
      return all().filter(
        (manifest): manifest is RuntimeDlcManifest => manifest.kind === "dlc",
      );
    }
    function dlcsForHost(hostAppId: string): RuntimeDlcManifest[] {
      return allDlcs().filter((manifest) => manifest.hostAppId === hostAppId);
    }
    function getPath(packageId: string): string | undefined {
      const manifest = get(packageId);
      if (!manifest) return undefined;
      if (manifest.kind === "dlc") {
        return manifest.isPrebuilt
          ? path.join(distPath, "apps", "prebuilt", packageId)
          : path.join(dlcDirectory, packageId);
      }
      if (manifest.isDevelopment) return registry.getSourcePath(packageId);
      return manifest.isPrebuilt
        ? path.join(distPath, "apps", "prebuilt", packageId)
        : path.join(appsDirectory, packageId);
    }
    const readImage = Effect.fn(function* (
      packageId: string,
      relativePath: string,
    ) {
      const imagePath = yield* resolveContainedPath(packageId, relativePath);
      const content = yield* io.readFile(imagePath);
      return `data:${imageMimeType(imagePath)};base64,${content.toString("base64")}`;
    });
    const getImage = Effect.fn(function* (
      packageId: string,
      relativePath: string,
    ) {
      return yield* readImage(packageId, relativePath).pipe(
        Effect.catch((error) =>
          Effect.sync(() => {
            log.warn(
              `Failed to read image ${relativePath} for ${packageId}:`,
              error,
            );
            return undefined;
          }),
        ),
      );
    });
    const getIcon = Effect.fn(function* (packageId: string) {
      const manifest = get(packageId);
      const packagePath = getPath(packageId);
      const fallback =
        manifest?.kind === "app" ? DEFAULT_PACKAGE_ICON_DATA_URL : undefined;
      const icon = manifest?.icon;
      if (!icon || !packagePath) return fallback;
      return yield* readImage(packageId, icon).pipe(
        Effect.catch((error) =>
          Effect.sync(() => {
            log.warn(`Failed to read icon for ${packageId}:`, error);
            return fallback;
          }),
        ),
      );
    });
    const getSize = Effect.fn(function* (packageId: string) {
      const packagePath = getPath(packageId);
      if (!packagePath) return undefined;
      return yield* Effect.catch(
        Effect.gen(function* () {
          const files = yield* io.glob("**/*", {
            cwd: packagePath,
            stats: true,
            followSymbolicLinks: false,
            onlyFiles: true,
          });
          return files.reduce((sum, file) => sum + (file.stats?.size ?? 0), 0);
        }),
        (error) =>
          Effect.sync(() => {
            log.warn(`Failed to calculate size for ${packageId}:`, error);
            return undefined;
          }),
      );
    });
    const resolveContainedPath = Effect.fn(function* (
      packageId: string,
      relativePath: string,
    ) {
      const manifest = get(packageId);
      const root = getPath(packageId);
      if (!manifest || !root)
        return yield* Effect.fail(
          new PackageResourceError({
            packageId,
            relativePath,
            reason: "not-installed",
            message: `Package ${packageId} is not installed`,
          }),
        );
      if (!relativePath || path.isAbsolute(relativePath)) {
        return yield* Effect.fail(
          new PackageResourceError({
            packageId,
            relativePath,
            reason: "invalid-path",
            message: "Package path must be relative",
          }),
        );
      }
      const target = path.resolve(root, relativePath);
      if (!isPathWithin(root, target, { allowRoot: false })) {
        return yield* Effect.fail(
          new PackageResourceError({
            packageId,
            relativePath,
            reason: "outside-root",
            message: "Package path escapes the package root",
          }),
        );
      }
      const [realRoot, realTarget] = yield* Effect.all(
        [io.realpath(root), io.realpath(target)],
        { concurrency: "unbounded" },
      );
      if (!isPathWithin(realRoot, realTarget)) {
        return yield* Effect.fail(
          new PackageResourceError({
            packageId,
            relativePath,
            reason: "outside-root",
            message: "Package path resolves outside the package root",
          }),
        );
      }
      return realTarget;
    });
    const resolveContainedDlcPath = Effect.fn(function* (
      dlcId: string,
      relativePath: string,
    ) {
      if (!getDlc(dlcId))
        return yield* Effect.fail(
          new PackageResourceError({
            packageId: dlcId,
            relativePath,
            reason: "not-installed",
            message: `DLC ${dlcId} is not installed`,
          }),
        );
      return yield* resolveContainedPath(dlcId, relativePath);
    });
    function imageMimeType(filePath: string): string {
      const types: Record<string, string> = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".svg": "image/svg+xml",
        ".gif": "image/gif",
        ".webp": "image/webp",
        ".ico": "image/x-icon",
      };
      return (
        types[path.extname(filePath).toLowerCase()] ??
        "application/octet-stream"
      );
    }
    return {
      dlcDirectory,
      get,
      has,
      all,
      getApp,
      hasApp,
      allApps,
      prebuiltApps,
      installedApps,
      developmentApps,
      listApps,
      getLaunchableApp,
      getDlc,
      hasDlc,
      allDlcs,
      dlcsForHost,
      getPath,
      getIcon,
      getImage,
      getSize,
      resolveContainedPath,
      resolveContainedDlcPath,
    };
  }),
);
