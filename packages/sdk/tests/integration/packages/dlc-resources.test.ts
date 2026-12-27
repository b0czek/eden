import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { bundle } from "@edenapp/genesis";
import type {
  AppManifest,
  DlcManifest,
  InstalledPackageInfo,
  OperationHandle,
  PackageInfo,
  UserProfile,
} from "@edenapp/types";
import * as Effect from "effect/Effect";
import type { EdenPackageChange } from "../../../src/api/control-plane";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const vendor: UserProfile = {
  username: "vendor",
  name: "Vendor",
  role: "vendor",
  grants: [],
  createdAt: 0,
  updatedAt: 0,
};

async function makeArchive(
  root: string,
  outputDirectory: string,
  manifest: AppManifest | DlcManifest,
  files: Record<string, string> = {},
): Promise<string> {
  const source = path.join(root, `source-${manifest.id}-${Math.random()}`);
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(
    path.join(source, "manifest.json"),
    JSON.stringify(manifest),
  );
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(source, relative);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }
  const output = path.join(
    outputDirectory,
    `${manifest.id}-${manifest.version}.edenite`,
  );
  const result = await bundle({ appDirectory: source, outputPath: output });
  if (!result.success) throw new Error(result.error);
  return `/${path.basename(output)}`;
}

describe("DLC package lifecycle", () => {
  let eden: TestEden;
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "eden-dlc-integration-"));
    eden = await createTestEden({
      root,
      config: { coreApps: ["com.example.host"] },
    });
  });

  afterEach(async () => {
    await eden.dispose();
    await fs.rm(root, { recursive: true, force: true });
  });

  it("installs only the package file that was inspected", async () => {
    const drive = path.join(root, "swap");
    const other = path.join(root, "other");
    await fs.mkdir(drive);
    await fs.mkdir(other);
    const manifest: AppManifest = {
      id: "com.example.swap",
      name: "Swap",
      version: "1.0.0",
      frontend: { entry: "index.html" },
    };
    const file = await makeArchive(root, drive, manifest, {
      "index.html": "inspected",
    });
    await makeArchive(root, other, manifest, { "index.html": "swapped" });
    await eden.runtime.effects.run(
      eden.runtime.volumes.register({
        id: "swap",
        label: "Swap",
        kind: "removable",
        rootPath: drive,
      }),
    );
    const source = { volume: "swap", path: file };
    const caller = { principal: { kind: "user" as const, profile: vendor } };
    const { digest } = await eden.execute<PackageInfo>(
      "package/get-info",
      { location: source },
      caller,
    );
    expect(digest).toBeDefined();

    const inspected = await fs.readFile(path.join(drive, file));
    await fs.copyFile(path.join(other, file), path.join(drive, file));
    await expect(
      eden.complete("package/install", { source, digest }, caller),
    ).rejects.toThrow("changed since it was inspected");
    expect(eden.runtime.services.catalog.get(manifest.id)).toBeUndefined();

    await fs.writeFile(path.join(drive, file), inspected);
    await eden.complete("package/install", { source, digest }, caller);
    await expect(
      fs.readFile(
        path.join(eden.paths.appsDirectory, manifest.id, "index.html"),
        "utf8",
      ),
    ).resolves.toBe("inspected");
  });

  it("holds the source-volume lease through archive extraction while eject drains", async () => {
    const driveRoot = path.join(root, "archive-source-volume");
    await fs.mkdir(driveRoot);
    const manifest: AppManifest = {
      id: "com.example.archive-lease",
      name: "Archive lease",
      version: "1.0.0",
      frontend: { entry: "index.html" },
    };
    const archive = await makeArchive(root, driveRoot, manifest, {
      "index.html": "<html>archive lease</html>",
    });
    let hostSawInstalled = false;
    await eden.runtime.effects.run(
      eden.runtime.volumes.register(
        {
          id: "archive-source",
          label: "Archive source",
          kind: "removable",
          rootPath: driveRoot,
        },
        {
          eject: () =>
            Effect.promise(async () => {
              hostSawInstalled =
                (await fs.readFile(
                  path.join(
                    eden.paths.appsDirectory,
                    manifest.id,
                    "index.html",
                  ),
                  "utf8",
                )) === "<html>archive lease</html>";
            }),
        },
      ),
    );
    const resources = eden.runtime.services.operations;
    let archiveReadStarted!: () => void;
    const reading = new Promise<void>((resolve) => {
      archiveReadStarted = resolve;
    });
    const off = resources.changed.on(({ payload: { snapshot } }) => {
      if (
        snapshot.command === "package/install" &&
        snapshot.phase === "extracting-archive"
      )
        archiveReadStarted();
    });
    const caller = { principal: { kind: "user" as const, profile: vendor } };
    const handle = await eden.execute<OperationHandle>(
      "package/install",
      { source: { volume: "archive-source", path: archive } },
      caller,
    );
    await reading;
    const removal = eden.runtime.effects.run(
      eden.runtime.volumes.eject("archive-source"),
    );
    expect(hostSawInstalled).toBe(false);
    expect(
      eden.runtime.volumes
        .list()
        .find((volume) => volume.id === "archive-source")?.state,
    ).toBe("ejecting");
    await expect(
      eden.runtime.effects.run(resources.wait(handle, caller)),
    ).resolves.toMatchObject({
      id: manifest.id,
    });
    await removal;
    expect(hostSawInstalled).toBe(true);
    expect(eden.runtime.volumes.list().map((volume) => volume.id)).toEqual([
      "home",
    ]);
    off();
  });

  it("accepts a package operation promptly and exposes real transaction completion", async () => {
    const manifest: AppManifest = {
      id: "com.example.operation-package",
      name: "Operation package",
      version: "1.0.0",
      frontend: { entry: "index.html" },
    };
    const archive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      manifest,
      { "index.html": "<html>operation</html>" },
    );
    const caller = { principal: { kind: "user" as const, profile: vendor } };
    const resources = eden.runtime.services.operations;
    const phases: string[] = [];
    const progress: unknown[] = [];
    const off = resources.changed.on(({ payload: { snapshot } }) => {
      if (snapshot.phase) phases.push(snapshot.phase);
      if (snapshot.progress) progress.push(snapshot.progress);
    });
    const handle = await eden.execute<OperationHandle>(
      "package/install",
      { source: { volume: "home", path: archive } },
      caller,
    );
    expect(resources.get(handle, caller).status).toBe("queued");
    await expect(
      eden.runtime.effects.run(resources.wait(handle, caller)),
    ).resolves.toMatchObject({
      id: manifest.id,
    });
    expect(phases).toEqual(
      expect.arrayContaining([
        "reading-archive",
        "extracting-archive",
        "applying-transaction",
        "committing-transaction",
        "registering-package",
      ]),
    );
    expect(resources.get(handle, caller)).toMatchObject({
      status: "succeeded",
    });
    expect(progress).toContainEqual({
      completed: 1,
      total: 1,
      unit: "packages",
    });
    const removal = await eden.execute<OperationHandle>(
      "package/uninstall",
      { packageId: manifest.id },
      caller,
    );
    await expect(
      eden.runtime.effects.run(resources.wait(removal, caller)),
    ).resolves.toBe(true);
    expect(eden.runtime.packages.list()).toEqual([]);
    off();
  });

  it("validates package command addresses and options before accessing files", async () => {
    const caller = { principal: { kind: "user" as const, profile: vendor } };
    const invalidLocations = [
      undefined,
      null,
      "/package.edenite",
      [],
      {},
      { volume: "home" },
      { path: "/package.edenite" },
      { volume: "", path: "/package.edenite" },
      { volume: 1, path: "/package.edenite" },
      { volume: "home", path: null },
      { volume: "home", path: 1 },
    ];
    for (const location of invalidLocations) {
      await expect(
        eden.execute("package/get-info", { location }, caller),
      ).rejects.toThrow("requires volume and path");
      await expect(
        eden.complete("package/install", { source: location }, caller),
      ).rejects.toThrow("requires volume and path");
    }
    await expect(
      eden.complete(
        "package/install",
        {
          source: { volume: "home", path: "/package.edenite" },
          replace: "yes",
        },
        caller,
      ),
    ).rejects.toThrow("boolean");
    expect(eden.runtime.packages.list()).toEqual([]);
  });

  it("inspects and installs packages through explicit location and host-path APIs", async () => {
    const driveRoot = path.join(root, "usb");
    await fs.mkdir(driveRoot);
    const manifest: AppManifest = {
      id: "com.example.drive-package",
      name: "Drive package",
      version: "1.0.0",
      frontend: { entry: "index.html" },
    };
    const archive = await makeArchive(root, driveRoot, manifest, {
      "index.html": "<html></html>",
    });
    const hostPath = path.join(driveRoot, path.basename(archive));
    await eden.runtime.effects.run(
      eden.runtime.volumes.register({
        id: "usb",
        label: "USB",
        kind: "removable",
        rootPath: driveRoot,
      }),
    );
    const location = { volume: "usb", path: archive };
    const caller = { principal: { kind: "user" as const, profile: vendor } };

    await expect(
      eden.runtime.effects.run(eden.runtime.packages.inspect(hostPath)),
    ).resolves.toMatchObject({
      success: true,
      manifest: { id: manifest.id },
    });
    await expect(
      eden.execute("package/get-info", { location }, caller),
    ).resolves.toMatchObject({ success: true, manifest: { id: manifest.id } });
    await expect(
      eden.execute("package/get-info", { location: hostPath }, caller),
    ).rejects.toThrow("requires volume and path");

    await expect(
      eden.runtime.effects.run(eden.runtime.packages.install(hostPath)),
    ).resolves.toMatchObject({
      id: manifest.id,
    });
    await eden.runtime.effects.run(
      eden.runtime.packages.uninstall(manifest.id),
    );
    await expect(
      eden.complete("package/install", { source: location }, caller),
    ).resolves.toMatchObject({ id: manifest.id });

    eden.runtime.volumes.unregister("usb");
    await expect(
      eden.runtime.effects.run(
        eden.runtime.services.packages.getPackageInfo(location),
      ),
    ).rejects.toMatchObject({ _tag: "VolumeUnavailable", volume: "usb" });
    await expect(
      eden.runtime.effects.run(
        eden.runtime.services.packages.installPackage(location),
      ),
    ).rejects.toMatchObject({
      _tag: "PackageLocationError",
      location,
      cause: { _tag: "VolumeUnavailable" },
    });

    await expect(
      eden.execute("package/get-info", { location }, caller),
    ).resolves.toMatchObject({
      success: false,
      error: expect.stringContaining("unavailable"),
    });
  });

  it("keeps runtime storage apart from installed packages", async () => {
    const caller = { principal: { kind: "user" as const, profile: vendor } };
    const storagePath = path.join(eden.paths.systemDirectory, "storage.db");
    const storage = await fs.readFile(storagePath);
    const archive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      {
        id: "storage.db",
        name: "Storage collision",
        version: "1.0.0",
        frontend: { entry: "index.html" },
      },
      { "index.html": "package data" },
    );

    await eden.complete(
      "package/install",
      { source: { volume: "home", path: archive } },
      caller,
    );
    await expect(
      fs.readFile(
        path.join(eden.paths.appsDirectory, "storage.db", "index.html"),
        "utf-8",
      ),
    ).resolves.toBe("package data");
    await expect(fs.readFile(storagePath)).resolves.toEqual(storage);
  });

  it("installs host-first, scopes access, persists, and cascades removal", async () => {
    const host: AppManifest = {
      id: "com.example.host",
      name: "Host",
      version: "1.0.0",
      frontend: { entry: "index.html" },
      dlc: { extensionPoints: [{ id: "themes", version: "1.2.0" }] },
    };
    const hostWithoutDlcs: AppManifest = {
      id: "com.example.plain-host",
      name: "Plain Host",
      version: "1.0.0",
      frontend: { entry: "index.html" },
    };
    const dlc: DlcManifest = {
      kind: "dlc",
      id: "com.example.theme",
      name: "Theme",
      version: "1.0.0",
      hostAppId: host.id,
      contributions: [{ extensionPoint: "themes", requires: "^1.0.0" }],
    };
    const hostArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      host,
      {
        "index.html": "<html></html>",
      },
    );
    const hostWithoutDlcsArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      hostWithoutDlcs,
      { "index.html": "<html></html>" },
    );
    const dlcArchive = await makeArchive(root, eden.paths.homeDirectory, dlc, {
      "payload/theme.json": '{"accent":"blue"}',
      "payload/value.mjs": 'export const accent = "blue";',
      "payload/entry.mjs":
        'import { accent } from "./value.mjs"; export default accent;',
    });
    const secondDlc: DlcManifest = {
      ...dlc,
      id: "com.example.theme-contrast",
      name: "Contrast Theme",
    };
    const secondDlcArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      secondDlc,
      { "payload/theme.json": '{"accent":"yellow"}' },
    );
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: hostArchive } },
      { principal: { kind: "user", profile: vendor } },
    );
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: hostWithoutDlcsArchive } },
      { principal: { kind: "user", profile: vendor } },
    );
    const settingsChanges: string[] = [];
    const stopTrackingSettings =
      eden.runtime.services.settingsPanels.changed.on(({ reason }) => {
        settingsChanges.push(reason);
      });
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: dlcArchive } },
      { principal: { kind: "user", profile: vendor } },
    );
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: secondDlcArchive } },
      { principal: { kind: "user", profile: vendor } },
    );
    stopTrackingSettings();
    expect(settingsChanges).toEqual(["catalog", "catalog"]);

    await expect(
      eden.execute<InstalledPackageInfo>(
        "package/self",
        {},
        {
          appId: host.id,
          principal: { kind: "user", profile: vendor },
        },
      ),
    ).resolves.toEqual({
      manifest: expect.objectContaining(host),
      dlcs: [
        {
          manifest: { ...dlc, isPrebuilt: false },
          rootUrl: expect.stringMatching(/^eden-dlc:\/\//),
        },
        {
          manifest: { ...secondDlc, isPrebuilt: false },
          rootUrl: expect.stringMatching(/^eden-dlc:\/\//),
        },
      ],
    });
    const { dlcs: resources } = await eden.execute<InstalledPackageInfo>(
      "package/self",
      {},
      { appId: host.id, principal: { kind: "user", profile: vendor } },
    );
    expect(new URL("payload/entry.mjs", resources[0].rootUrl).href).toMatch(
      /^eden-dlc:\/\/resource\//,
    );

    const inspectorAppId = "com.example.inspector";
    const permissions = eden.runtime.services.permissions;
    const views = eden.runtime.services.views;
    const inspectorViewId = await eden.runtime.effects.run(
      views.createView(
        inspectorAppId,
        {
          id: inspectorAppId,
          name: "Package Inspector",
          version: "1.0.0",
          frontend: { entry: "index.html" },
        },
        root,
        undefined,
      ),
    );
    const inspectorWebContentsId =
      views.getViewInfo(inspectorViewId)?.view.webContents.id;
    if (inspectorWebContentsId === undefined) {
      throw new Error("Expected inspector WebContents");
    }
    await expect(
      eden.execute(
        "package/get",
        { packageId: host.id },
        {
          appId: inspectorAppId,
          principal: { kind: "user", profile: vendor },
        },
      ),
    ).rejects.toThrow("package/read");
    permissions.registerApp(inspectorAppId, ["package/read"]);
    await expect(
      eden.execute<InstalledPackageInfo>(
        "package/get",
        { packageId: hostWithoutDlcs.id },
        {
          appId: inspectorAppId,
          webContentsId: inspectorWebContentsId,
          principal: { kind: "user", profile: vendor },
        },
      ),
    ).resolves.toEqual({
      manifest: expect.objectContaining(hostWithoutDlcs),
      dlcs: [],
    });
    const inspectedHost = await eden.execute<InstalledPackageInfo>(
      "package/get",
      { packageId: host.id },
      {
        appId: inspectorAppId,
        webContentsId: inspectorWebContentsId,
        principal: { kind: "user", profile: vendor },
      },
    );
    expect(inspectedHost).toEqual({
      manifest: expect.objectContaining(host),
      dlcs: [
        {
          manifest: { ...dlc, isPrebuilt: false },
          rootUrl: expect.stringMatching(/^eden-dlc:\/\//),
        },
        {
          manifest: { ...secondDlc, isPrebuilt: false },
          rootUrl: expect.stringMatching(/^eden-dlc:\/\//),
        },
      ],
    });
    const inspectedModuleUrl = new URL(
      "payload/entry.mjs",
      inspectedHost.dlcs[0].rootUrl,
    ).href;
    await expect(
      eden.platform.requestResource("eden-dlc", {
        url: inspectedModuleUrl,
        method: "GET",
        webContentsId: inspectorWebContentsId,
      }),
    ).resolves.toMatchObject({ status: 200 });
    await eden.runtime.effects.run(views.removeView(inspectorViewId));
    await expect(
      eden.platform.requestResource("eden-dlc", {
        url: inspectedModuleUrl,
        method: "GET",
        webContentsId: inspectorWebContentsId,
      }),
    ).resolves.toEqual({ status: 403 });
    await expect(
      eden.execute<InstalledPackageInfo>(
        "package/get",
        { packageId: dlc.id },
        {
          appId: inspectorAppId,
          principal: { kind: "user", profile: vendor },
        },
      ),
    ).resolves.toEqual({
      manifest: { ...dlc, isPrebuilt: false },
      dlcs: [],
    });
    await expect(
      eden.execute<{ size?: number }>(
        "package/get-size",
        { packageId: dlc.id },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).resolves.toEqual({ size: expect.any(Number) });

    const { dlcs: rendererResources } =
      await eden.execute<InstalledPackageInfo>(
        "package/self",
        {},
        {
          appId: host.id,
          webContentsId: 41,
          principal: { kind: "user", profile: vendor },
        },
      );
    const moduleUrl = new URL("payload/entry.mjs", rendererResources[0].rootUrl)
      .href;
    await expect(
      eden.platform.requestResource("eden-dlc", {
        url: moduleUrl,
        method: "GET",
        webContentsId: 42,
      }),
    ).resolves.toEqual({ status: 403 });
    await expect(
      eden.platform.requestResource("eden-dlc", {
        url: `${rendererResources[0].rootUrl}%2e%2e%2fmanifest.json`,
        method: "GET",
        webContentsId: 41,
      }),
    ).resolves.toEqual({ status: 403 });
    await expect(
      eden.platform.requestResource("eden-dlc", {
        url: moduleUrl,
        method: "GET",
        webContentsId: 41,
      }),
    ).resolves.toMatchObject({
      status: 200,
      filePath: expect.stringMatching(/payload[/\\]entry\.mjs$/),
    });
    await expect(
      eden.platform.requestResource("eden-dlc", {
        url: moduleUrl,
        method: "POST",
        webContentsId: 41,
      }),
    ).resolves.toEqual({ status: 403 });

    await eden.dispose();
    eden = await createTestEden({ root, config: { coreApps: [host.id] } });
    expect(eden.runtime.packages.list({ kind: "dlc" })).toEqual([
      { ...dlc, isPrebuilt: false },
      { ...secondDlc, isPrebuilt: false },
    ]);
    const changes: EdenPackageChange[] = [];
    const uninstallSettingsChanges: string[] = [];
    const stopTrackingUninstallSettings =
      eden.runtime.services.settingsPanels.changed.on(({ reason }) => {
        uninstallSettingsChanges.push(reason);
      });
    const unsubscribe = eden.runtime.packages.onChanged((change) =>
      changes.push(change),
    );
    await eden.runtime.effects.run(eden.runtime.packages.uninstall(host.id));
    unsubscribe();
    stopTrackingUninstallSettings();
    expect(uninstallSettingsChanges).toEqual(["catalog", "catalog", "catalog"]);
    expect(eden.runtime.packages.list({ kind: "dlc" })).toEqual([]);
    expect(changes).toEqual([
      {
        type: "uninstalled",
        kind: "dlc",
        packageId: dlc.id,
        hostAppId: host.id,
      },
      {
        type: "uninstalled",
        kind: "dlc",
        packageId: secondDlc.id,
        hostAppId: host.id,
      },
      { type: "uninstalled", kind: "app", packageId: host.id },
    ]);
  }, 30_000);

  it("rejects missing or incompatible hosts and mutations while the host runs", async () => {
    const missing: DlcManifest = {
      kind: "dlc",
      id: "com.example.missing-theme",
      name: "Missing Theme",
      version: "1.0.0",
      hostAppId: "com.example.missing",
      contributions: [{ extensionPoint: "themes", requires: "^1.0.0" }],
    };
    const missingArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      missing,
    );
    await expect(
      eden.complete(
        "package/install",
        { source: { volume: "home", path: missingArchive } },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).rejects.toThrow("is not installed");

    const host: AppManifest = {
      id: "com.example.host",
      name: "Host",
      version: "1.0.0",
      frontend: { entry: "index.html" },
      dlc: { extensionPoints: [{ id: "themes", version: "2.0.0" }] },
    };
    const hostArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      host,
      {
        "index.html": "<html></html>",
      },
    );
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: hostArchive } },
      { principal: { kind: "user", profile: vendor } },
    );
    const incompatible = {
      ...missing,
      id: "com.example.old-theme",
      hostAppId: host.id,
    };
    const incompatibleArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      incompatible,
    );
    await expect(
      eden.complete(
        "package/install",
        { source: { volume: "home", path: incompatibleArchive } },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).rejects.toThrow("incompatible");

    const unknownPoint: DlcManifest = {
      ...missing,
      id: "com.example.unknown-point",
      hostAppId: host.id,
      contributions: [
        { extensionPoint: "language-highlighters", requires: "^2.0.0" },
      ],
    };
    const unknownPointArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      unknownPoint,
    );
    await expect(
      eden.complete(
        "package/install",
        { source: { volume: "home", path: unknownPointArchive } },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).rejects.toThrow("does not declare extension point");

    const compatible: DlcManifest = {
      ...missing,
      id: "com.example.current-theme",
      hostAppId: host.id,
      contributions: [{ extensionPoint: "themes", requires: "^2.0.0" }],
    };
    const compatibleArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      compatible,
    );
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: compatibleArchive } },
      { principal: { kind: "user", profile: vendor } },
    );
    await expect(
      eden.runtime.effects.run(
        eden.runtime.packages.isHotReloadEnabled(compatible.id),
      ),
    ).rejects.toThrow("is not an installed app");
    await expect(
      eden.runtime.effects.run(
        eden.runtime.packages.toggleHotReload(compatible.id),
      ),
    ).rejects.toThrow("is not an installed app");

    await eden.runtime.effects.run(
      eden.runtime.users.create({
        username: "runner",
        name: "Runner",
        role: "standard",
        password: "password",
      }),
    );
    await eden.runtime.effects.run(
      eden.runtime.sessions.login("runner", "password"),
    );
    await eden.complete("process/launch", { appId: host.id });
    await expect(
      eden.complete("package/uninstall", { packageId: host.id }),
    ).rejects.toThrow("must be stopped");
    await expect(
      eden.complete("package/uninstall", { packageId: compatible.id }),
    ).rejects.toThrow("must be stopped");
    await expect(
      eden.complete(
        "package/install",
        { source: { volume: "home", path: compatibleArchive }, replace: true },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).rejects.toThrow("must be stopped");
  }, 30_000);

  it("requires replacement confirmation and removes incompatible DLCs atomically", async () => {
    const hostV1: AppManifest = {
      id: "com.example.host",
      name: "Host",
      version: "1.0.0",
      frontend: { entry: "index.html" },
      dlc: { extensionPoints: [{ id: "themes", version: "1.0.0" }] },
    };
    const dlc: DlcManifest = {
      kind: "dlc",
      id: "com.example.v1-theme",
      name: "V1 Theme",
      version: "1.0.0",
      hostAppId: hostV1.id,
      contributions: [{ extensionPoint: "themes", requires: "^1.0.0" }],
    };
    const hostV2: AppManifest = {
      ...hostV1,
      version: "2.0.0",
      dlc: { extensionPoints: [{ id: "themes", version: "2.0.0" }] },
    };
    const [hostV1Archive, hostV2Archive, dlcArchive] = await Promise.all([
      makeArchive(root, eden.paths.homeDirectory, hostV1, {
        "index.html": "v1",
      }),
      makeArchive(root, eden.paths.homeDirectory, hostV2, {
        "index.html": "v2",
      }),
      makeArchive(root, eden.paths.homeDirectory, dlc),
    ]);
    const caller = { principal: { kind: "user" as const, profile: vendor } };
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: hostV1Archive } },
      caller,
    );
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: dlcArchive } },
      caller,
    );

    await expect(
      eden.complete(
        "package/install",
        { source: { volume: "home", path: hostV2Archive } },
        caller,
      ),
    ).rejects.toThrow("confirmation is required");
    expect(eden.runtime.packages.get(hostV1.id)?.manifest.version).toBe(
      "1.0.0",
    );
    expect(eden.runtime.packages.get(dlc.id)).toEqual({
      manifest: { ...dlc, isPrebuilt: false },
      dlcs: [],
    });

    await eden.complete(
      "package/install",
      { source: { volume: "home", path: hostV2Archive }, replace: true },
      caller,
    );
    expect(eden.runtime.packages.get(hostV1.id)?.manifest.version).toBe(
      "2.0.0",
    );
    expect(eden.runtime.packages.get(dlc.id)).toBeUndefined();

    await expect(
      eden.complete(
        "package/install",
        { source: { volume: "home", path: hostV2Archive } },
        caller,
      ),
    ).rejects.toThrow("reinstall confirmation");
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: hostV2Archive }, replace: true },
      caller,
    );
    await eden.complete(
      "package/install",
      { source: { volume: "home", path: hostV1Archive }, replace: true },
      caller,
    );
    expect(eden.runtime.packages.get(hostV1.id)?.manifest.version).toBe(
      "1.0.0",
    );
  }, 30_000);

  it("loads and protects built-in DLCs from the prebuilt package directory", async () => {
    await eden.dispose();
    eden = await createTestEden({
      root,
      autoStart: false,
      config: { coreApps: ["com.example.builtin-host"] },
    });
    const host: AppManifest = {
      id: "com.example.builtin-host",
      name: "Built-in Host",
      version: "1.0.0",
      frontend: { entry: "index.html" },
      icon: "icon.svg",
      dlc: { extensionPoints: [{ id: "themes", version: "1.0.0" }] },
    };
    const dlc: DlcManifest = {
      kind: "dlc",
      id: "com.example.builtin-theme",
      name: "Built-in Theme",
      version: "1.0.0",
      icon: "icon.svg",
      hostAppId: host.id,
      contributions: [{ extensionPoint: "themes", requires: "^1.0.0" }],
    };
    const prebuiltRoot = path.join(eden.paths.distPath, "apps", "prebuilt");
    const hostRoot = path.join(prebuiltRoot, host.id);
    const dlcRoot = path.join(prebuiltRoot, dlc.id);
    const installedHostRoot = path.join(eden.paths.appsDirectory, host.id);
    const installedDlcRoot = path.join(
      eden.paths.appsDirectory,
      ".dlcs",
      dlc.id,
    );
    await Promise.all([
      fs.mkdir(hostRoot, { recursive: true }),
      fs.mkdir(path.join(dlcRoot, "payload"), { recursive: true }),
      fs.mkdir(installedHostRoot, { recursive: true }),
      fs.mkdir(installedDlcRoot, { recursive: true }),
    ]);
    await Promise.all([
      fs.writeFile(path.join(hostRoot, "manifest.json"), JSON.stringify(host)),
      fs.writeFile(path.join(hostRoot, "index.html"), "<html></html>"),
      fs.writeFile(path.join(hostRoot, "icon.svg"), "<svg></svg>"),
      fs.writeFile(path.join(dlcRoot, "manifest.json"), JSON.stringify(dlc)),
      fs.writeFile(path.join(dlcRoot, "icon.svg"), "<svg></svg>"),
      fs.writeFile(
        path.join(dlcRoot, "payload/theme.json"),
        '{"builtIn":true}',
      ),
      fs.writeFile(
        path.join(installedHostRoot, "manifest.json"),
        JSON.stringify({ ...host, version: "9.0.0" }),
      ),
      fs.writeFile(
        path.join(installedDlcRoot, "manifest.json"),
        JSON.stringify({ ...dlc, version: "9.0.0" }),
      ),
    ]);

    await eden.start();
    const replacementArchive = await makeArchive(
      root,
      eden.paths.homeDirectory,
      { ...dlc, version: "2.0.0" },
      { "payload/theme.json": '{"builtIn":false}' },
    );

    expect(eden.runtime.packages.get(host.id)?.manifest).toMatchObject({
      id: host.id,
      version: "1.0.0",
      isPrebuilt: true,
    });
    expect(eden.runtime.packages.get(dlc.id)).toEqual({
      manifest: { ...dlc, isPrebuilt: true },
      dlcs: [],
    });
    expect(eden.runtime.services.catalog.getPath(dlc.id)).toBe(dlcRoot);
    await expect(
      eden.runtime.effects.run(eden.runtime.packages.getSize(dlc.id)),
    ).resolves.toBeGreaterThan(0);
    await expect(
      eden.runtime.effects.run(eden.runtime.packages.getIcon(dlc.id)),
    ).resolves.toMatch(/^data:image\/svg\+xml;base64,/);
    await expect(
      eden.execute<InstalledPackageInfo>(
        "package/self",
        {},
        {
          appId: host.id,
          principal: { kind: "user", profile: vendor },
        },
      ),
    ).resolves.toMatchObject({
      manifest: { id: host.id, isPrebuilt: true },
      dlcs: [
        {
          manifest: { id: dlc.id, isPrebuilt: true },
          rootUrl: expect.stringMatching(/^eden-dlc:\/\//),
        },
      ],
    });
    await expect(
      eden.complete(
        "package/install",
        { source: { volume: "home", path: replacementArchive }, replace: true },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).rejects.toThrow("bundled DLC");
    await expect(
      eden.complete(
        "package/uninstall",
        { packageId: dlc.id },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).rejects.toThrow("bundled DLC");
    await expect(
      eden.complete(
        "package/uninstall",
        { packageId: host.id },
        { principal: { kind: "user", profile: vendor } },
      ),
    ).rejects.toThrow("system app");
  });
});
