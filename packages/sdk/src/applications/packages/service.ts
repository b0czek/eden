import * as path from "node:path";
import * as genesisBundler from "@edenapp/genesis";
import type {
  FilesystemLocation,
  InstalledPackageInfo,
  InstalledPackageManifest,
  RuntimeAppManifest,
  RuntimeDlcManifest,
} from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { asError, fromPromise } from "../../core/effects/io";
import type { Event } from "../../core/events/event";
import { scopedEvent } from "../../core/events/scoped";
import { RuntimeContexts } from "../../core/execution/runtime-contexts";
import { Permissions } from "../../core/ipc/permissions";
import type {
  OperationReporter,
  OperationTask,
} from "../../core/operations/task";
import type { FilesystemPathError } from "../../platform/filesystem/errors";
import { FilesystemIoFailed } from "../../platform/filesystem/native-errors";
import { io } from "../../platform/filesystem/native-io";
import { Filesystem } from "../../platform/filesystem/service";
import type { VolumeUnavailable } from "../../platform/filesystem/volumes/errors";
import { log } from "../../platform/logging/logger";
import { AppsDirectory, DistPath, RuntimeConfig } from "../../runtime/inputs";
import { PackageCatalog } from "./catalog";
import { createPackageDevelopment } from "./development";
import { createPackageDiscovery } from "./discovery";
import { DlcResources } from "./dlc-resources";
import type {
  PackageArchiveInstallError,
  PackageDevelopmentFailure,
  PackageInstallError,
  PackageRejected,
  PackageRemovalError,
} from "./errors";
import {
  PackageArchiveError,
  PackageInitializationError,
  PackageLocationError,
} from "./errors";
import { fileIconUrl } from "./file-icon";
import { InstalledPackages } from "./installed";
import { createPackageManifests } from "./manifests";
import { createPackageMutations } from "./mutations";
import type { PackageHostControl } from "./ports";
import { PackageTransactions } from "./transactions";
import type {
  InstalledPackageListOptions,
  PackageEvents,
  PackageInspection,
} from "./types";

export interface Packages {
  installed: Event<PackageEvents["installed"]>;
  uninstalled: Event<PackageEvents["uninstalled"]>;
  /** Lets Eden stop and start hosts for changes of their DLCs. Returns what
   * ends that. */
  connectHostControl: (control: PackageHostControl) => () => void;
  initialize: () => Effect.Effect<
    void,
    PackageInitializationError | FilesystemIoFailed
  >;
  getPackageInfo: (
    location: FilesystemLocation,
  ) => Effect.Effect<
    PackageInspection,
    PackageArchiveError | FilesystemPathError
  >;
  getPackageInfoFromHostPath: (
    hostPath: string,
  ) => Effect.Effect<PackageInspection, PackageArchiveError>;
  /** The icon inside a package file as a data URL, if it is safe to show. */
  getPackageFileIcon: (
    location: FilesystemLocation,
  ) => Effect.Effect<string | undefined>;
  listInstalledPackages: {
    (
      options: InstalledPackageListOptions & { kind: "app" },
    ): RuntimeAppManifest[];
    (
      options: InstalledPackageListOptions & { kind: "dlc" },
    ): RuntimeDlcManifest[];
    (options?: InstalledPackageListOptions): InstalledPackageManifest[];
  };
  getInstalledPackage: (
    packageId: string,
  ) => InstalledPackageManifest | undefined;
  getAppForLaunch: (appId: string) => RuntimeAppManifest | undefined;
  getInstalledPackageInfo: (
    packageId: string,
    webContentsId?: number,
  ) => InstalledPackageInfo | undefined;
  getPackageIcon: (packageId: string) => Effect.Effect<string | undefined>;
  getPackageSize: (packageId: string) => Effect.Effect<number | undefined>;
  prepareInstallPackage: (
    location: FilesystemLocation,
    replacementConfirmed?: boolean,
    expectedDigest?: string,
  ) => OperationTask<
    InstalledPackageManifest,
    PackageInstallError | VolumeUnavailable
  >;
  installPackage: (
    location: FilesystemLocation,
    replacementConfirmed?: boolean,
    reporter?: OperationReporter | undefined,
    expectedDigest?: string,
  ) => Effect.Effect<
    RuntimeAppManifest | RuntimeDlcManifest,
    PackageInstallError
  >;
  installPackageFromHostPath: (
    hostPath: string,
    replacementConfirmed?: boolean,
    reporter?: OperationReporter | undefined,
  ) => Effect.Effect<
    RuntimeAppManifest | RuntimeDlcManifest,
    PackageArchiveInstallError
  >;
  uninstallPackage: (
    packageId: string,
    reporter?: OperationReporter | undefined,
  ) => Effect.Effect<boolean, PackageRemovalError>;
  reloadPackage: (
    packageId: string,
  ) => Effect.Effect<undefined, PackageDevelopmentFailure>;
  isHotReloadEnabled: (
    packageId: string,
  ) => Effect.Effect<boolean, PackageRejected>;
  toggleHotReload: (
    packageId: string,
  ) => Effect.Effect<boolean, PackageDevelopmentFailure>;
}

export const Packages = Context.Service<"eden/Packages", Packages>(
  "eden/Packages",
);

export const PackagesLive = Layer.effect(
  Packages,
  Effect.gen(function* () {
    const appsDirectory = yield* AppsDirectory;
    const distPath = yield* DistPath;
    const config = yield* RuntimeConfig;
    const permissions = yield* Permissions;
    const filesystem = yield* Filesystem;
    const registry = yield* InstalledPackages;
    const catalog = yield* PackageCatalog;
    const dlcResources = yield* DlcResources;
    const packageTransactions = yield* PackageTransactions;
    const runtimeContexts = yield* RuntimeContexts;
    const prebuiltPackagesDirectory = path.join(distPath, "apps", "prebuilt");
    const installed = yield* scopedEvent<PackageEvents["installed"]>();
    const uninstalled = yield* scopedEvent<PackageEvents["uninstalled"]>();
    const manifests = createPackageManifests(config);
    const discovery = createPackageDiscovery({
      appsDirectory,
      prebuiltPackagesDirectory,
      config,
      registry,
      catalog,
      permissions,
      manifests,
    });
    let hostControl: PackageHostControl | undefined;
    function connectHostControl(control: PackageHostControl) {
      hostControl = control;
      return () => {
        if (hostControl === control) hostControl = undefined;
      };
    }
    const mutations = createPackageMutations({
      appsDirectory,
      catalog,
      registry,
      permissions,
      runtimeContexts,
      hostControl: () => hostControl,
      manifests,
      packageTransactions,
      installed,
      uninstalled,
    });
    const {
      installPackageFromHostPath,
      uninstallPackage,
      getIncompatibleDlcs,
    } = mutations;
    const { reloadPackage, isHotReloadEnabled, toggleHotReload } =
      createPackageDevelopment({
        config,
        catalog,
        registry,
        permissions,
        manifests,
        installed,
        getIncompatibleDlcs,
      });
    const initialize = Effect.fn(
      function* () {
        // Ensure apps directory exists
        yield* io.mkdir(appsDirectory, { recursive: true });
        yield* io.mkdir(catalog.dlcDirectory, { recursive: true });
        yield* packageTransactions.initialize();
        // Discover built-in packages and register apps before resolving DLC hosts.
        const prebuiltDlcs = yield* discovery.loadPrebuiltPackages();
        const prebuiltDlcIds = new Set(prebuiltDlcs.map((dlc) => dlc.id));
        // Load installed apps
        yield* discovery.loadInstalledApps(prebuiltDlcIds);
        // Development sources intentionally win over installed and prebuilt apps.
        if (config.development) {
          yield* discovery.loadDevelopmentApps(prebuiltDlcIds);
        }
        yield* discovery.loadPrebuiltDlcs(prebuiltDlcs);
        yield* discovery.loadInstalledDlcs(prebuiltDlcIds);
        const prebuiltAppCount = catalog.prebuiltApps().length;
        const installedAppCount = catalog.installedApps().length;
        const prebuiltDlcCount = catalog
          .allDlcs()
          .filter((dlc) => dlc.isPrebuilt).length;
        const installedDlcCount = catalog.allDlcs().length - prebuiltDlcCount;
        log.info(
          `Packages initialized. Found ${prebuiltAppCount} built-in apps, ${prebuiltDlcCount} built-in DLCs, ${installedAppCount} installed apps, and ${installedDlcCount} installed DLCs.`,
        );
      },
      Effect.mapError((cause) =>
        cause instanceof FilesystemIoFailed
          ? cause
          : new PackageInitializationError({ message: cause.message, cause }),
      ),
    );
    const getPackageInfo = (location: FilesystemLocation) =>
      filesystem.withVolume(location, getPackageInfoFromHostPath);
    const getPackageFileIcon = (location: FilesystemLocation) =>
      filesystem
        .withVolume(location, (hostPath) =>
          fromPromise(() => genesisBundler.readIcon(hostPath)),
        )
        .pipe(
          Effect.map((icon) => icon && fileIconUrl(icon)),
          Effect.catch((error) =>
            Effect.sync(() => {
              log.warn(`Failed to read the icon of ${location.path}:`, error);
              return undefined;
            }),
          ),
        );
    const getPackageInfoFromHostPath = Effect.fn(function* (hostPath: string) {
      const resolvedPath = path.resolve(hostPath);
      const info = yield* fromPromise(
        () => genesisBundler.getInfo(resolvedPath),
        (cause) =>
          new PackageArchiveError({
            path: resolvedPath,
            operation: "inspect",
            message: asError(cause).message,
            cause,
          }),
      );
      if (!info.success || !info.manifest)
        return yield* Effect.fail(
          new PackageArchiveError({
            path: resolvedPath,
            operation: "inspect",
            message:
              info.error ?? "Package archive does not contain a manifest",
            cause: info,
          }),
        );
      const manifest = info.manifest;
      if (manifest.kind === "dlc") {
        const host = catalog.getApp(manifest.hostAppId);
        const existing = catalog.getDlc(manifest.id);
        const runningHosts = [host?.id, existing?.hostAppId].filter(
          (id): id is string => !!id && !!runtimeContexts.get(id),
        );
        const compatibilityErrors = host
          ? genesisBundler.isDlcCompatible(host, manifest).errors
          : [`Host app ${manifest.hostAppId} is not installed`];
        return {
          manifest,
          checksum: info.checksum,
          digest: info.digest,
          preview: {
            kind: "dlc" as const,
            existingVersion: existing?.version,
            host,
            compatibilityErrors,
            hostRunning: runningHosts.length > 0,
            hostRestarts:
              runningHosts.length > 0 &&
              runningHosts.every((id) => hostControl?.canSuspend(id) === true),
            replaceable: !existing?.isPrebuilt,
          },
        };
      }
      const existing = catalog.getApp(manifest.id);
      const incompatibleDlcs = getIncompatibleDlcs(manifest);
      return {
        manifest,
        checksum: info.checksum,
        digest: info.digest,
        preview: {
          kind: "app" as const,
          existingVersion: existing?.version,
          incompatibleDlcs,
          hostRunning: !!existing && !!runtimeContexts.get(existing.id),
          replaceable:
            (!existing || (!existing.isPrebuilt && !existing.isDevelopment)) &&
            incompatibleDlcs.every((dlc) => !dlc.isPrebuilt),
        },
      };
    });
    function listInstalledPackages(
      options: InstalledPackageListOptions & { kind: "app" },
    ): RuntimeAppManifest[];
    function listInstalledPackages(
      options: InstalledPackageListOptions & { kind: "dlc" },
    ): RuntimeDlcManifest[];
    function listInstalledPackages(
      options?: InstalledPackageListOptions,
    ): InstalledPackageManifest[];
    function listInstalledPackages(
      options: InstalledPackageListOptions = {},
    ): InstalledPackageManifest[] {
      const apps = options.kind === "dlc" ? [] : catalog.listApps(options);
      const dlcs =
        options.kind === "app"
          ? []
          : options.hostAppId
            ? catalog.dlcsForHost(options.hostAppId)
            : catalog.allDlcs();
      return [...apps, ...dlcs];
    }
    function getInstalledPackage(
      packageId: string,
    ): InstalledPackageManifest | undefined {
      return catalog.get(packageId);
    }
    function getAppForLaunch(appId: string): RuntimeAppManifest | undefined {
      return mutations.isHostChanging(appId)
        ? undefined
        : catalog.getApp(appId);
    }
    function getInstalledPackageInfo(
      packageId: string,
      webContentsId?: number,
    ): InstalledPackageInfo | undefined {
      const manifest = getInstalledPackage(packageId);
      if (!manifest) return undefined;
      if (manifest.kind === "dlc") return { manifest, dlcs: [] };
      return {
        manifest,
        dlcs: dlcResources.list(manifest.id, webContentsId),
      };
    }
    const getPackageIcon = catalog.getIcon;
    const getPackageSize = catalog.getSize;
    function prepareInstallPackage(
      location: FilesystemLocation,
      replacementConfirmed: boolean = false,
      expectedDigest?: string,
    ): OperationTask<
      InstalledPackageManifest,
      PackageInstallError | VolumeUnavailable
    > {
      return filesystem.prepareVolumeOperation([location.volume], (reporter) =>
        installPackage(
          location,
          replacementConfirmed,
          reporter,
          expectedDigest,
        ),
      );
    }
    const installPackage = Effect.fn(function* (
      location: FilesystemLocation,
      replacementConfirmed: boolean = false,
      reporter?: OperationReporter,
      expectedDigest?: string,
    ) {
      return yield* filesystem
        .withVolume(location, (hostPath) =>
          installPackageFromHostPath(
            hostPath,
            replacementConfirmed,
            reporter,
            expectedDigest,
          ),
        )
        .pipe(
          Effect.catchTag(
            ["FilesystemAccessDenied", "VolumeUnavailable"],
            (cause) =>
              Effect.fail(
                new PackageLocationError({
                  location,
                  message: cause.message,
                  cause,
                }),
              ),
          ),
        );
    });
    return {
      installed,
      uninstalled,
      connectHostControl,
      initialize,
      getPackageInfo,
      getPackageInfoFromHostPath,
      getPackageFileIcon,
      listInstalledPackages,
      getInstalledPackage,
      getAppForLaunch,
      getInstalledPackageInfo,
      getPackageIcon,
      getPackageSize,
      prepareInstallPackage,
      installPackage,
      installPackageFromHostPath,
      uninstallPackage,
      reloadPackage,
      isHotReloadEnabled,
      toggleHotReload,
    };
  }),
);
