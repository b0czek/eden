import { statSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type {
  FilesystemVolume,
  SearchProgress,
  UserProfile,
} from "@edenapp/types";
import * as Effect from "effect/Effect";
import { fromPromise } from "../../../../src/core/effects/io";
import { decodeLaunchContext } from "../../../../src/core/utils/app-launch-context";
import { createFileTransfers } from "../../../../src/platform/filesystem/transfers";
import { testApp } from "../../../support/apps";
import { gate } from "../../../support/async";
import { createTestCaller } from "../../../support/callers";
import {
  createTestEden,
  type TestEden,
} from "../../../support/create-test-eden";
import { registerTestVolume } from "../../../support/filesystem";
import { connectViewStreams, readAll } from "../../../support/streams";

const appId = "com.example.volumes";

function requireValue<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("Expected an active resource");
  return value;
}

describe("consumer-managed filesystem volumes", () => {
  let eden: TestEden;
  let usbRoot: string;
  let user: UserProfile;

  beforeEach(async () => {
    eden = await createTestEden();
    ({ user } = await createTestCaller(eden, appId, ["fs/*", "volume/*"], {
      directoryRestriction: "operators/one",
    }));
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    usbRoot = await registerTestVolume(eden, {
      id: "usb",
      label: "Thumb drive",
      kind: "removable",
    });
  });

  afterEach(async () => {
    await eden?.dispose();
  });

  const execute = <T = unknown>(command: string, args: unknown = {}) =>
    eden.complete<T>(command, args, {
      appId,
      principal: { kind: "user", profile: user },
    });

  async function connectSearch() {
    eden.runtime.services.installedPackages.register(testApp(appId));
    await eden.complete("process/launch", { appId });
    const view = connectViewStreams(eden, appId);
    return async (location: string, pattern: string, limit?: number) =>
      readAll<SearchProgress>(
        await view.open("fs/search", {
          location: { volume: "usb", path: location },
          pattern,
          limit,
        }),
      );
  }
  const paths = (progress: SearchProgress | undefined) =>
    progress?.results.map((result) => `${result.type}:${result.location.path}`);

  const invoke = (id: string, command: string, args: unknown) =>
    eden.executeFromView(
      eden.getAppView(id).view.webContents.id,
      command,
      args,
    );

  it("inspects and moves dangling links without following their leaf targets", async () => {
    const location = (name: string) => ({ volume: "usb", path: `/${name}` });
    await fs.mkdir(path.join(usbRoot, "docs"));
    await fs.mkdir(path.join(usbRoot, "trash"));
    await fs.writeFile(
      path.join(usbRoot, "docs", "target.txt"),
      "target contents",
    );
    await fs.symlink("target.txt", path.join(usbRoot, "docs", "link.txt"));
    await execute("fs/mv", {
      from: location("docs/link.txt"),
      to: location("trash/content"),
    });
    await expect(
      execute("fs/lstat", { location: location("trash/content") }),
    ).resolves.toMatchObject({ isSymbolicLink: true });
    await execute("fs/mv", {
      from: location("trash/content"),
      to: location("docs/link.txt"),
    });
    expect(await fs.readlink(path.join(usbRoot, "docs", "link.txt"))).toBe(
      "target.txt",
    );
    expect(
      await fs.readFile(path.join(usbRoot, "docs", "target.txt"), "utf8"),
    ).toBe("target contents");
    await fs.symlink(eden.paths.homeDirectory, path.join(usbRoot, "escape"));
    await expect(
      execute("fs/lstat", { location: location("escape/private.txt") }),
    ).rejects.toThrow("outside");
    await expect(
      execute("fs/lstat", { location: location("escape") }),
    ).resolves.toMatchObject({ isSymbolicLink: true });
    await execute("fs/delete", { location: location("escape") });
    expect((await fs.stat(eden.paths.homeDirectory)).isDirectory()).toBe(true);
  });

  it("publishes detached metadata without revealing mount paths", async () => {
    const changes: FilesystemVolume[][] = [];
    const stop = eden.runtime.volumes.onChanged((volumes) =>
      changes.push(volumes),
    );
    const mount = path.join(eden.paths.root, "network");
    await fs.mkdir(mount);
    await eden.runtime.effects.run(
      eden.runtime.volumes.register({
        id: "network",
        label: "Mounted share",
        kind: "network",
        rootPath: mount,
      }),
    );
    const volumes = await execute<FilesystemVolume[]>("volume/list");
    expect(volumes.map((volume) => volume.id)).toEqual([
      "home",
      "usb",
      "network",
    ]);
    expect(volumes[2]).toEqual({
      id: "network",
      label: "Mounted share",
      kind: "network",
      readOnly: false,
      supportsWatch: false,
      supportsEject: false,
      supportsTrash: false,
      state: "ready",
    });
    expect(volumes.some((volume) => "rootPath" in volume)).toBe(false);
    changes[0][0].label = "Changed";
    volumes[1].label = "Changed";
    expect(eden.runtime.volumes.list()[0].label).toBe("Home");
    expect(eden.runtime.volumes.list()[1].label).toBe("Thumb drive");
    stop();
    eden.runtime.volumes.unregister("network");
    expect(changes).toHaveLength(1);
  });

  it("leaves a hidden volume out of the lists and keeps its files available", async () => {
    eden.runtime.services.installedPackages.register(testApp(appId));
    await eden.complete("process/launch", { appId });
    const { webContents } = eden.getAppView(appId).view;
    await invoke(appId, "event/subscribe", { eventName: "volume/changed" });
    await invoke(appId, "event/subscribe", { eventName: "fs/changed" });
    const received = (type: string) =>
      eden.platform.effects.flatMap((effect) =>
        effect.type === "message-sent" &&
        effect.webContentsId === webContents.id
          ? effect.args.filter(
              (message) => (message as { type?: string }).type === type,
            )
          : [],
      );
    const hostChanges: FilesystemVolume[][] = [];
    eden.runtime.volumes.onChanged((volumes) => hostChanges.push(volumes));
    const visible = ["home", "usb"];
    const listed = async () =>
      (await execute<FilesystemVolume[]>("volume/list")).map(({ id }) => id);

    const root = await registerTestVolume(eden, {
      id: "videos",
      label: "Videos",
      kind: "local",
      readOnly: true,
      hidden: true,
    });
    await fs.writeFile(path.join(root, "intro.txt"), "contents");
    expect(await listed()).toEqual(visible);
    expect(eden.runtime.volumes.list().map(({ id }) => id)).toEqual(visible);
    expect(hostChanges).toEqual([]);
    expect(received("volume/changed")).toEqual([]);

    const location = { volume: "videos", path: "/intro.txt" };
    const directory = { volume: "videos", path: "/" };
    expect(await execute("fs/readdir", { location: directory })).toEqual([
      "intro.txt",
    ]);
    const handle = await execute("fs/open", { location, mode: "read" });
    expect(await execute("fs/read", { location: handle })).toBe("contents");
    await execute("fs/close", { handle });
    await expect(
      execute("fs/write", { location, content: "changed" }),
    ).rejects.toThrow("read-only");

    // A change of another volume must not end a watch on the hidden one.
    const watch = (await invoke(appId, "fs/watch", {
      location: directory,
    })) as { watchId: string };
    eden.runtime.volumes.unregister("usb");
    expect(hostChanges.map((volumes) => volumes.map(({ id }) => id))).toEqual([
      ["home"],
    ]);
    expect(received("volume/changed")).toEqual([
      {
        type: "volume/changed",
        payload: { volumes: [expect.objectContaining({ id: "home" })] },
      },
    ]);
    expect(received("fs/changed")).toEqual([]);

    eden.runtime.volumes.unregister("videos");
    expect(received("fs/changed")).toEqual([
      {
        type: "fs/changed",
        payload: { watchId: watch.watchId, kind: "volume-removed" },
      },
    ]);
    expect(hostChanges).toHaveLength(1);
    await expect(execute("fs/read", { location })).rejects.toThrow(
      "unavailable",
    );
  });

  it("authorizes volume discovery independently of file access", async () => {
    const permissions = eden.runtime.services.permissions;
    permissions.registerApp(appId, ["fs/*"]);
    await expect(execute("volume/list")).rejects.toThrow("volume/read");
    await expect(
      execute("event/subscribe", { eventName: "volume/changed" }),
    ).rejects.toThrow("volume/read");

    permissions.registerApp(appId, ["volume/read"]);
    await expect(execute("volume/list")).resolves.toContainEqual(
      expect.objectContaining({ id: "usb" }),
    );
    await expect(
      execute("event/subscribe", { eventName: "volume/changed" }),
    ).resolves.toBeUndefined();
    await execute("event/unsubscribe", { eventName: "volume/changed" });
    await expect(
      execute("fs/readdir", { location: { volume: "usb", path: "/" } }),
    ).rejects.toThrow("fs/read");
  });

  it.each([
    ["volume/list", {}],
    ["volume/eject", { volume: "usb" }],
  ])("requires an execution principal for %s", async (command, args) => {
    await eden.runtime.effects.run(eden.runtime.sessions.logout());
    await expect(eden.execute(command, args)).rejects.toThrow(
      "Caller has no volume execution principal",
    );
    expect(eden.runtime.volumes.list()).toContainEqual(
      expect.objectContaining({ id: "usb", state: "ready" }),
    );
  });

  it("enforces folder restrictions while sharing registered volumes", async () => {
    await execute("fs/write", {
      location: { volume: "home", path: "/operators/one/report.txt" },
      content: "private",
    });
    await execute("fs/write", {
      location: { volume: "usb", path: "/report.txt" },
      content: "shared",
    });
    const second = await eden.runtime.effects.run(
      eden.runtime.users.create({
        username: "second",
        name: "Second",
        password: "password",
        directoryRestriction: "operators/two",
        grants: ["*"],
      }),
    );
    await expect(
      eden.complete(
        "fs/read",
        { location: { volume: "usb", path: "/report.txt" } },
        { appId, principal: { kind: "user", profile: second } },
      ),
    ).resolves.toBe("shared");
    await expect(
      eden.complete(
        "fs/exists",
        { location: { volume: "home", path: "/operators/one/report.txt" } },
        { appId, principal: { kind: "user", profile: second } },
      ),
    ).rejects.toThrow("outside of the allowed directory");
    await expect(
      fs.readFile(
        path.join(eden.paths.homeDirectory, "operators/one/report.txt"),
        "utf8",
      ),
    ).resolves.toBe("private");
  });

  it("validates locations at filesystem and file-opening command boundaries", async () => {
    const location = { volume: "usb" };
    const validLocation = { volume: "usb", path: "/report.txt" };
    const requests: [string, unknown][] = [
      ...[
        "fs/read",
        "fs/read-binary",
        "fs/exists",
        "fs/mkdir",
        "fs/readdir",
        "fs/stat",
        "fs/lstat",
        "fs/watch",
        "fs/resolve",
        "fs/delete",
        "file/open",
        "file/get-handler",
        "file/remove-default-handler",
        "file/get-supported-handlers",
      ].map((command): [string, unknown] => [command, { location }]),
      ["fs/write", { location, content: "report" }],
      ["fs/write-binary", { location, content: new Uint8Array([1]) }],
      ["fs/search", { location, pattern: "report" }],
      ["file/open-with", { location, appId }],
      ["file/set-default-handler", { location, appId }],
      ["fs/cp", { from: location, to: validLocation }],
      ["fs/cp", { from: validLocation, to: location }],
      ["fs/mv", { from: location, to: validLocation }],
      ["fs/mv", { from: validLocation, to: location }],
    ];

    for (const [command, args] of requests) {
      await expect(execute(command, args)).rejects.toMatchObject({
        name: "ValiError",
        message: expect.stringContaining("requires volume and path"),
      });
    }
    await expect(fs.readdir(usbRoot)).resolves.toEqual([]);
  });

  it("rejects invalid command options without changing files", async () => {
    const location = { volume: "usb", path: "/report.txt" };
    const destination = { volume: "usb", path: "/copy.txt" };
    await execute("fs/write", { location, content: "original" });
    const requests: [string, unknown][] = [
      ["fs/write", { location, content: 1 }],
      ["fs/write-binary", { location, content: [1] }],
      ["fs/read", { location, encoding: "unsupported" }],
      ["fs/search", { location, pattern: 1 }],
      ["fs/search", { location, pattern: "report", limit: -1 }],
      ["fs/search", { location, pattern: "report", limit: 0.5 }],
      ["fs/unwatch", { watchId: 1 }],
      ["file/open-with", { location, appId: 1 }],
      ["file/set-default-handler", { location, appId: "" }],
      ["fs/cp", { from: location, to: destination, overwrite: "yes" }],
      ["fs/mv", { from: location, to: destination, overwrite: "yes" }],
    ];

    for (const [command, args] of requests) {
      await expect(execute(command, args)).rejects.toMatchObject({
        name: "ValiError",
      });
    }
    await expect(
      fs.readFile(path.join(usbRoot, "report.txt"), "utf8"),
    ).resolves.toBe("original");
    await expect(fs.readdir(usbRoot)).resolves.toEqual(["report.txt"]);
  });

  it("rejects missing volumes, invalid roots, and sandbox escapes", async () => {
    await expect(
      execute("fs/read", { volume: "usb", path: "/report.txt" }),
    ).rejects.toMatchObject({ name: "ValiError" });
    await expect(
      execute("fs/read", { location: { path: "/report.txt" } }),
    ).rejects.toThrow("requires volume and path");
    await expect(
      execute("fs/exists", {
        location: { volume: "absent", path: "/report.txt" },
      }),
    ).rejects.toThrow("unavailable");
    await expect(
      execute("fs/read", {
        location: { volume: "usb", path: "/../outside.txt" },
      }),
    ).rejects.toThrow("outside");
    await fs.symlink(eden.paths.homeDirectory, path.join(usbRoot, "escape"));
    await expect(
      execute("fs/exists", {
        location: { volume: "usb", path: "/escape/report.txt" },
      }),
    ).rejects.toThrow("outside");
    await expect(
      execute("fs/write", {
        location: { volume: "usb", path: "/escape/report.txt" },
        content: "escape",
      }),
    ).rejects.toThrow("outside");
    await expect(
      execute("fs/delete", { location: { volume: "usb", path: "/" } }),
    ).rejects.toThrow("volume root");
    await expect(
      eden.runtime.effects.run(
        eden.runtime.volumes.register({
          id: "home",
          label: "Home",
          kind: "local",
          rootPath: usbRoot,
        }),
      ),
    ).rejects.toThrow("cannot be 'home'");
    await expect(
      eden.runtime.effects.run(
        eden.runtime.volumes.register({
          id: "usb",
          label: "Duplicate",
          kind: "local",
          rootPath: usbRoot,
        }),
      ),
    ).rejects.toMatchObject({
      _tag: "VolumeRegistrationRejected",
      volume: "usb",
    });
    const missingRoot = path.join(eden.paths.root, "missing-mount");
    await expect(
      eden.runtime.effects.run(
        eden.runtime.volumes.register({
          id: "missing",
          label: "Missing",
          kind: "local",
          rootPath: missingRoot,
        }),
      ),
    ).rejects.toMatchObject({
      _tag: "FilesystemIoFailed",
      operation: "realpath",
      path: missingRoot,
      cause: expect.objectContaining({ code: "ENOENT" }),
    });
    await expect(fs.stat(missingRoot)).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("returns false for dangling symlinks on an available volume", async () => {
    await fs.symlink("missing.txt", path.join(usbRoot, "dangling.txt"));

    await expect(
      execute("fs/exists", {
        location: { volume: "usb", path: "/dangling.txt" },
      }),
    ).resolves.toBe(false);
    await expect(
      execute("fs/exists", {
        location: { volume: "usb", path: "/missing.txt" },
      }),
    ).resolves.toBe(false);
  });

  it("enforces permissions and read-only status on both transfer ends", async () => {
    const root = path.join(eden.paths.root, "readonly");
    await fs.mkdir(root);
    await fs.writeFile(path.join(root, "report.txt"), "read-only source");
    await eden.runtime.effects.run(
      eden.runtime.volumes.register({
        id: "readonly",
        label: "Read-only",
        kind: "local",
        rootPath: root,
        readOnly: true,
      }),
    );
    const source = { volume: "readonly", path: "/report.txt" };
    const destination = { volume: "home", path: "/operators/one/report.txt" };
    await execute("fs/cp", { from: source, to: destination });
    await expect(execute("fs/read", { location: destination })).resolves.toBe(
      "read-only source",
    );
    await expect(
      execute("fs/mv", {
        from: source,
        to: { volume: "home", path: "/operators/one/moved.txt" },
      }),
    ).rejects.toThrow("read-only");
    await expect(
      execute("fs/cp", {
        from: destination,
        to: { volume: "readonly", path: "/copy.txt" },
      }),
    ).rejects.toThrow("read-only");
    await expect(
      execute("fs/write-binary", {
        location: { ...source },
        content: new Uint8Array([1]),
      }),
    ).rejects.toThrow("read-only");
    await expect(
      execute("fs/mkdir", {
        location: { volume: "readonly", path: "/folder" },
      }),
    ).rejects.toThrow("read-only");
    eden.runtime.services.permissions.registerApp("reader", ["fs/read"]);
    await expect(
      eden.complete(
        "fs/write",
        { location: { volume: "usb", path: "/file" }, content: "denied" },
        { appId: "reader", principal: { kind: "user", profile: user } },
      ),
    ).rejects.toThrow("Permission denied");
  });

  it("searches nested folders by ranked, case-insensitive fuzzy name", async () => {
    const files = [
      "Report.pdf",
      "archive/old-report.txt",
      "archive/2024/q1/q2/q3/deep/quarterly-report.txt",
      "Projects/NewTestSuite/notes.txt",
      ".hidden/report.txt",
      "node_modules/report/index.js",
    ];
    for (const file of files) {
      await fs.mkdir(path.dirname(path.join(usbRoot, file)), {
        recursive: true,
      });
      await fs.writeFile(path.join(usbRoot, file), "");
    }
    await fs.symlink(eden.paths.homeDirectory, path.join(usbRoot, "linked"));
    const search = await connectSearch();

    const progress = await search("/", "REPORT");
    expect(paths(progress[0])).toEqual(["file:/Report.pdf"]);
    expect(progress[0]?.searched).toBe(5);
    expect(paths(progress.at(-1))).toEqual([
      "file:/Report.pdf",
      "file:/archive/old-report.txt",
      "file:/archive/2024/q1/q2/q3/deep/quarterly-report.txt",
    ]);
    const searched = progress.map((chunk) => chunk.searched);
    expect(searched).toEqual([...searched].sort((a, b) => a - b));
    expect(searched.at(-1)).toBe(14);

    expect(paths((await search("/", "nts", 2)).at(-1))).toEqual([
      "folder:/Projects/NewTestSuite",
      "file:/Projects/NewTestSuite/notes.txt",
    ]);
    expect(paths((await search("/archive/", "report")).at(-1))).toEqual([
      "file:/archive/old-report.txt",
      "file:/archive/2024/q1/q2/q3/deep/quarterly-report.txt",
    ]);
    const listing = await search("/", "");
    expect(listing).toHaveLength(1);
    expect(paths(listing[0])).toEqual([
      "folder:/archive",
      "folder:/node_modules",
      "folder:/Projects",
      "file:/linked",
      "file:/Report.pdf",
    ]);
  });

  it("copies and moves files across Home and registered volumes", async () => {
    const home = { volume: "home", path: "/operators/one/nested/report.txt" };
    const usb = { volume: "usb", path: "/nested/report.txt" };
    await execute("fs/write", { location: { ...home }, content: "report" });
    await execute("fs/cp", { from: home, to: usb });
    await expect(execute("fs/read", { location: usb })).resolves.toBe("report");
    const search = await connectSearch();
    expect((await search("/", "report")).at(-1)?.results).toEqual([
      {
        location: { volume: "usb", path: "/nested/report.txt" },
        name: "report.txt",
        type: "file",
      },
    ]);
    await execute("fs/write", { location: { ...usb }, content: "updated" });
    await execute("fs/mv", { from: usb, to: home, overwrite: true });
    await expect(execute("fs/read", { location: home })).resolves.toBe(
      "updated",
    );
    await expect(execute("fs/exists", { location: usb })).resolves.toBe(false);
  });

  it.each(["copy", "move"] as const)(
    "restores an overwritten destination when the source disconnects during %s",
    async (operation) => {
      const source = path.join(usbRoot, "source.txt");
      const destinationRoot = path.join(
        eden.paths.homeDirectory,
        requireValue(user.directoryRestriction),
      );
      await fs.mkdir(destinationRoot, { recursive: true });
      const destination = path.join(destinationRoot, "original.txt");
      await fs.writeFile(source, "replacement");
      await fs.writeFile(destination, "original");
      const sourceLease = requireValue(
        await eden.runtime.effects.run(
          eden.runtime.services.volumes.root("usb"),
        ),
      );
      const transfer = createFileTransfers();
      await expect(
        Effect.runPromise(
          transfer[operation]({
            source,
            destination,
            destinationLabel: "home:/operators/one/original.txt",
            overwrite: true,
            assertSourceActive: () =>
              Effect.gen(function* () {
                // Disconnect after the original has been staged, before copying starts.
                if (
                  (yield* fromPromise(() => fs.readdir(destinationRoot))).some(
                    (name) => name.startsWith(".original.txt.eden-transfer-"),
                  )
                ) {
                  eden.runtime.volumes.unregister("usb");
                }
                yield* sourceLease.assertActive();
              }),
            assertDestinationActive: () =>
              Effect.asVoid(fromPromise(() => fs.stat(destinationRoot))),
          }),
        ),
      ).rejects.toThrow("unavailable");
      await expect(fs.readFile(destination, "utf8")).resolves.toBe("original");
      await expect(fs.readdir(destinationRoot)).resolves.toEqual([
        "original.txt",
      ]);
      await expect(fs.readFile(source, "utf8")).resolves.toBe("replacement");
    },
  );

  it.each(["file", "directory"] as const)(
    "preserves the target when copying an absolute link to a %s",
    async (kind) => {
      const target = path.join(usbRoot, "target");
      if (kind === "directory") await fs.mkdir(target);
      const contentPath = kind === "directory" ? "/report.txt" : "";
      await fs.writeFile(`${target}${contentPath}`, "linked report");
      await fs.symlink(target, path.join(usbRoot, "link"));

      for (const volume of ["usb", "home"]) {
        await execute("fs/cp", {
          from: { volume: "usb", path: "/link" },
          to: {
            volume,
            path: volume === "home" ? "/operators/one/copy" : "/copy",
          },
        });
        const root =
          volume === "usb"
            ? usbRoot
            : path.join(
                eden.paths.homeDirectory,
                requireValue(user.directoryRestriction),
              );
        await expect(fs.readlink(path.join(root, "copy"))).resolves.toBe(
          target,
        );
        await expect(
          fs.readFile(`${path.join(root, "copy")}${contentPath}`, "utf8"),
        ).resolves.toBe("linked report");
        const read = execute("fs/read", {
          location: {
            volume,
            path: `${volume === "home" ? "/operators/one" : ""}/copy${contentPath}`,
          },
        });
        if (volume === "usb") await expect(read).resolves.toBe("linked report");
        else await expect(read).rejects.toThrow("outside");
      }
    },
  );

  it("preserves relative and absolute link text inside a copied tree", async () => {
    const sourceRoot = path.join(usbRoot, "tree");
    await fs.mkdir(path.join(sourceRoot, "nested"), { recursive: true });
    await fs.writeFile(path.join(sourceRoot, "target.txt"), "linked report");
    await fs.symlink("target.txt", path.join(sourceRoot, "relative.txt"));
    await fs.symlink(
      "../target.txt",
      path.join(sourceRoot, "nested/relative.txt"),
    );
    await fs.symlink(
      path.join(sourceRoot, "target.txt"),
      path.join(sourceRoot, "absolute.txt"),
    );
    const externalTarget = path.join(usbRoot, "external.txt");
    await fs.writeFile(externalTarget, "external");
    await fs.symlink(externalTarget, path.join(sourceRoot, "external.txt"));
    await execute("fs/cp", {
      from: { volume: "usb", path: "/tree" },
      to: { volume: "home", path: "/operators/one/copy" },
    });
    await fs.rm(sourceRoot, { recursive: true });
    const destinationRoot = path.join(
      eden.paths.homeDirectory,
      requireValue(user.directoryRestriction),
      "copy",
    );
    for (const link of ["relative.txt", "nested/relative.txt"]) {
      await expect(
        execute("fs/read", {
          location: { volume: "home", path: `/operators/one/copy/${link}` },
        }),
      ).resolves.toBe("linked report");
    }
    await expect(
      fs.readlink(path.join(destinationRoot, "relative.txt")),
    ).resolves.toBe("target.txt");
    await expect(
      fs.readlink(path.join(destinationRoot, "nested/relative.txt")),
    ).resolves.toBe("../target.txt");
    await expect(
      fs.readlink(path.join(destinationRoot, "absolute.txt")),
    ).resolves.toBe(path.join(sourceRoot, "target.txt"));
    await expect(
      fs.readlink(path.join(destinationRoot, "external.txt")),
    ).resolves.toBe(externalTarget);
    await expect(
      execute("fs/read", {
        location: { volume: "home", path: "/operators/one/copy/external.txt" },
      }),
    ).rejects.toThrow("outside");
  });

  it("passes complete addresses to stopped and running file handlers", async () => {
    const handlerId = "com.example.volume-handler";
    const handler = testApp(handlerId, {
      name: "Handler",
      fileHandlers: [{ name: "Folders", directories: true }],
    });
    eden.runtime.services.installedPackages.register(handler);
    await execute("fs/mkdir", {
      location: { volume: "usb", path: "/same-path" },
    });
    await execute("fs/mkdir", {
      location: { volume: "home", path: "/operators/one/same-path" },
    });
    const usb = { volume: "usb", path: "/same-path" };
    await expect(execute("file/open", { location: usb })).resolves.toEqual({
      success: true,
      appId: handlerId,
    });
    const created = eden.platform.effects
      .filter((effect) => effect.type === "view-created")
      .at(-1);
    if (created?.type !== "view-created")
      throw new Error("Handler view was not created");
    expect(
      decodeLaunchContext(
        created.options.webPreferences?.additionalArguments ?? [],
      ),
    ).toEqual({ appId: handlerId, args: [], file: usb });
    const view = eden.getAppView(handlerId);
    await eden.executeFromView(view.view.webContents.id, "event/subscribe", {
      eventName: "file/opened",
    });
    await expect(
      execute("file/open", {
        location: { volume: "home", path: "/operators/one/same-path" },
      }),
    ).resolves.toEqual({ success: true, appId: handlerId });
    const messages = eden.platform.effects.flatMap((effect) =>
      effect.type === "message-sent" &&
      effect.webContentsId === view.view.webContents.id
        ? effect.args
        : [],
    );
    expect(messages).toContainEqual({
      type: "file/opened",
      payload: {
        location: { volume: "home", path: "/operators/one/same-path" },
        isDirectory: true,
        appId: handlerId,
      },
    });
  });

  it("allows another picker after a drive disconnects during provider startup", async () => {
    const providerId = "com.example.volume-picker";
    const registry = eden.runtime.services.installedPackages;
    registry.register(testApp(appId));
    registry.register(testApp(providerId));
    eden.runtime.services.permissions.registerApp(providerId, [
      "file-picker/display",
    ]);
    await eden.complete("process/launch", { appId });

    const launched = gate();
    const stop = eden.runtime.services.processes.launched.on(({ instance }) => {
      if (instance.manifest.id === providerId) launched.release();
    });
    try {
      const opening = invoke(appId, "file-picker/open", {
        mode: "open",
        allowedVolumes: ["usb"],
      });
      const failed = expect(opening).rejects.toThrow("unavailable");
      await launched.promise;
      eden.runtime.volumes.unregister("usb");
      await invoke(providerId, "event/subscribe", {
        eventName: "file-picker/opened",
      });
      await invoke(providerId, "file-picker/register-display", {});
      await failed;
      const messages = () =>
        eden.platform.effects.flatMap((effect) =>
          effect.type === "message-sent" ? effect.args : [],
        );
      expect(messages()).not.toContainEqual(
        expect.objectContaining({ type: "file-picker/opened" }),
      );

      const opened = (await invoke(appId, "file-picker/open", {
        mode: "open",
        allowedVolumes: ["home"],
      })) as { requestId: string };
      expect(messages()).toContainEqual({
        type: "file-picker/opened",
        payload: {
          picker: expect.objectContaining({
            requestId: opened.requestId,
            initialLocation: { volume: "home", path: "/operators/one" },
          }),
        },
      });
      await expect(
        invoke(providerId, "file-picker/resolve", {
          requestId: opened.requestId,
          reason: "cancel",
        }),
      ).resolves.toEqual({ success: true });
    } finally {
      stop();
    }
  });

  it("keeps picker selections within allowed, available volumes", async () => {
    const providerId = "com.example.volume-picker";
    const registry = eden.runtime.services.installedPackages;
    for (const id of [appId, providerId]) {
      registry.register(testApp(id, { name: "Picker test" }));
      await eden.complete("process/launch", { appId: id });
    }
    eden.runtime.services.permissions.registerApp(providerId, [
      "file-picker/display",
      "fs/read",
    ]);
    await invoke(providerId, "file-picker/register-display", {});
    await expect(
      invoke(appId, "file-picker/open", {
        mode: "open",
        initialLocation: { volume: "home", path: "/operators/two" },
      }),
    ).rejects.toThrow("outside of the allowed directory");
    const opened = (await invoke(appId, "file-picker/open", {
      mode: "open",
      multiple: true,
      allowedVolumes: ["home"],
    })) as { requestId: string };
    const resolve = (requestId: string, locations: unknown) =>
      invoke(providerId, "file-picker/resolve", {
        requestId,
        reason: "select",
        locations,
      });
    const home = { volume: "home", path: "/operators/one" };
    const usb = { volume: "usb", path: "/" };
    for (const locations of [undefined, null, {}, "home", []]) {
      await expect(resolve(opened.requestId, locations)).rejects.toThrow(
        "nonempty locations array",
      );
    }
    for (const location of [
      null,
      1,
      {},
      { volume: "home" },
      { volume: "", path: "/" },
    ]) {
      await expect(resolve(opened.requestId, [home, location])).rejects.toThrow(
        "Filesystem location requires volume and path",
      );
    }
    await expect(resolve(opened.requestId, [home, usb])).rejects.toThrow(
      "not allowed",
    );
    eden.runtime.services.permissions.registerApp(appId, [
      "fs/*",
      "file-picker/display",
    ]);
    await expect(
      invoke(appId, "file-picker/resolve", {
        requestId: opened.requestId,
        reason: "select",
        locations: [home],
      }),
    ).rejects.toThrow("Only the display provider");
    await expect(
      resolve(opened.requestId, [home, { ...home, path: "/Documents" }]),
    ).resolves.toEqual({ success: true });

    const removable = (await invoke(appId, "file-picker/open", {
      mode: "open",
      multiple: true,
      initialLocation: usb,
    })) as { requestId: string };
    eden.runtime.volumes.unregister("usb");
    await expect(resolve(removable.requestId, [home, usb])).rejects.toThrow(
      "unavailable",
    );
    await invoke(providerId, "file-picker/resolve", {
      requestId: removable.requestId,
      reason: "cancel",
    });

    let enteredHost!: () => void;
    let rejectRemoval!: (error: Error) => void;
    const hostEntered = new Promise<void>((resolve) => {
      enteredHost = resolve;
    });
    await eden.runtime.effects.run(
      eden.runtime.volumes.register(
        {
          id: "usb",
          label: "Thumb drive",
          kind: "removable",
          rootPath: usbRoot,
        },
        {
          eject: () =>
            Effect.promise(
              () =>
                new Promise<void>((_resolve, reject) => {
                  rejectRemoval = reject;
                  enteredHost();
                }),
            ),
        },
      ),
    );
    const pending = (await invoke(appId, "file-picker/open", {
      mode: "open",
      initialLocation: usb,
    })) as { requestId: string };
    const removal = eden.runtime.effects.run(eden.runtime.volumes.eject("usb"));
    await hostEntered;
    await expect(resolve(pending.requestId, [usb])).rejects.toThrow(
      "being removed",
    );
    rejectRemoval(new Error("Device busy"));
    await expect(removal).rejects.toThrow("Device busy");
    await expect(resolve(pending.requestId, [usb])).resolves.toEqual({
      success: true,
    });

    await eden.runtime.effects.run(
      eden.runtime.volumes.register({
        id: "readonly",
        label: "Read-only drive",
        kind: "removable",
        rootPath: usbRoot,
        readOnly: true,
      }),
    );
    const readonly = { volume: "readonly", path: "/" };
    const read = (await invoke(appId, "file-picker/open", {
      mode: "open",
      multiple: true,
    })) as { requestId: string };
    await expect(resolve(read.requestId, [home, readonly])).resolves.toEqual({
      success: true,
    });
    const save = (await invoke(appId, "file-picker/open", {
      mode: "save",
    })) as { requestId: string };
    await expect(resolve(save.requestId, [home, readonly])).rejects.toThrow(
      "read-only",
    );
    await expect(resolve(save.requestId, [home])).resolves.toEqual({
      success: true,
    });
  });

  const crossDeviceTest =
    statSync(os.tmpdir()).dev !== statSync(process.cwd()).dev ? it : it.skip;
  crossDeviceTest("moves across a real filesystem boundary", async () => {
    const otherRoot = await fs.mkdtemp(
      path.join(process.cwd(), ".eden-volume-test-"),
    );
    try {
      await eden.runtime.effects.run(
        eden.runtime.volumes.register({
          id: "other-device",
          label: "Other filesystem",
          kind: "local",
          rootPath: otherRoot,
        }),
      );
      const source = {
        volume: "home",
        path: "/operators/one/cross-device/report.txt",
      };
      await execute("fs/write", {
        location: { ...source },
        content: "cross-device report",
      });
      const sourceRoot = path.join(
        eden.paths.homeDirectory,
        requireValue(user.directoryRestriction),
        "cross-device",
      );
      await fs.symlink("report.txt", path.join(sourceRoot, "relative.txt"));
      const from = { volume: "home", path: "/operators/one/cross-device" };
      await execute("fs/mv", {
        from,
        to: { volume: "other-device", path: "/moved" },
      });
      for (const name of ["report.txt", "relative.txt"]) {
        await expect(
          execute("fs/read", {
            location: { volume: "other-device", path: `/moved/${name}` },
          }),
        ).resolves.toBe("cross-device report");
      }
      await expect(execute("fs/exists", { location: from })).resolves.toBe(
        false,
      );
    } finally {
      eden.runtime.volumes.unregister("other-device");
      await fs.rm(otherRoot, { recursive: true, force: true });
    }
  });

  const deletionFailureTest =
    statSync(os.tmpdir()).dev !== statSync(process.cwd()).dev &&
    process.getuid?.() !== 0
      ? it
      : it.skip;
  deletionFailureTest(
    "retains a completed cross-device copy when source deletion fails",
    async () => {
      const otherRoot = await fs.mkdtemp(
        path.join(process.cwd(), ".eden-volume-test-"),
      );
      const lockedDirectory = path.join(
        eden.paths.homeDirectory,
        "operators/one/locked",
      );
      try {
        await eden.runtime.effects.run(
          eden.runtime.volumes.register({
            id: "other-device",
            label: "Other filesystem",
            kind: "local",
            rootPath: otherRoot,
          }),
        );
        const source = {
          volume: "home",
          path: "/operators/one/locked/report.txt",
        };
        const destination = { volume: "other-device", path: "/report.txt" };
        await execute("fs/write", {
          location: { ...source },
          content: "preserve this copy",
        });
        await fs.chmod(lockedDirectory, 0o555);
        await expect(
          execute("fs/mv", { from: source, to: destination }),
        ).rejects.toThrow("could not completely remove the source");
        await expect(
          execute("fs/read", { location: destination }),
        ).resolves.toBe("preserve this copy");
        await expect(execute("fs/read", { location: source })).resolves.toBe(
          "preserve this copy",
        );
      } finally {
        await fs.chmod(lockedDirectory, 0o755);
        eden.runtime.volumes.unregister("other-device");
        await fs.rm(otherRoot, { recursive: true, force: true });
      }
    },
  );

  it("revokes old registrations and never recreates an absent mount", async () => {
    const lease = requireValue(
      await eden.runtime.effects.run(eden.runtime.services.volumes.root("usb")),
    );
    expect(eden.runtime.volumes.unregister("usb")).toBe(true);
    await expect(
      execute("fs/exists", {
        location: { volume: "usb", path: "/report.txt" },
      }),
    ).rejects.toThrow("unavailable");
    await eden.runtime.effects.run(
      eden.runtime.volumes.register({
        id: "usb",
        label: "Reconnected",
        kind: "removable",
        rootPath: usbRoot,
      }),
    );
    await expect(Effect.runPromise(lease.assertActive())).rejects.toThrow(
      "unavailable",
    );
    await fs.rename(usbRoot, `${usbRoot}-removed`);
    await expect(
      execute("fs/exists", {
        location: { volume: "usb", path: "/report.txt" },
      }),
    ).rejects.toMatchObject({ code: "ENOENT" });
    await expect(
      execute("fs/write", {
        location: { volume: "usb", path: "/nested/report.txt" },
        content: "never write here",
      }),
    ).rejects.toThrow();
    await expect(fs.stat(usbRoot)).rejects.toMatchObject({ code: "ENOENT" });
    await fs.mkdir(usbRoot);
    await expect(
      execute("fs/write", {
        location: { volume: "usb", path: "/report.txt" },
        content: "wrong root",
      }),
    ).rejects.toThrow("mount has changed");
    await expect(fs.readdir(usbRoot)).resolves.toEqual([]);
  });

  it.each(["unplug", "eject"])(
    "invalidates owned watches and sends live volume inventory on %s",
    async (removal) => {
      const app = testApp(appId, { name: "Volumes" });
      eden.runtime.services.installedPackages.register(app);
      await eden.complete("process/launch", { appId });
      const view = eden.getAppView(appId);
      const webContentsId = view.view.webContents.id;
      const invoke = (command: string, args: unknown) =>
        eden.executeFromView(webContentsId, command, args, {
          waitForCompletion: true,
        });
      await invoke("event/subscribe", { eventName: "fs/changed" });
      await invoke("event/subscribe", { eventName: "volume/changed" });
      if (removal === "eject") {
        eden.runtime.volumes.unregister("usb");
        await eden.runtime.effects.run(
          eden.runtime.volumes.register(
            {
              id: "usb",
              label: "USB",
              kind: "removable",
              rootPath: usbRoot,
            },
            {
              eject: () =>
                Effect.promise(async () => {
                  // Native watches are released before the host's OS removal starts.
                  await expect(
                    invoke("fs/unwatch", { watchId: result.watchId }),
                  ).rejects.toThrow("not owned");
                }),
            },
          ),
        );
      }
      const result = (await invoke("fs/watch", {
        location: { volume: "usb", path: "/" },
      })) as {
        watchId: string;
      };
      if (removal === "eject") await invoke("volume/eject", { volume: "usb" });
      else eden.runtime.volumes.unregister("usb");
      const messages = eden.platform.effects.flatMap((effect) =>
        effect.type === "message-sent" && effect.webContentsId === webContentsId
          ? effect.args
          : [],
      );
      expect(messages).toContainEqual({
        type: "fs/changed",
        payload: { watchId: result.watchId, kind: "volume-removed" },
      });
      expect(messages).toContainEqual({
        type: "volume/changed",
        payload: { volumes: [expect.objectContaining({ id: "home" })] },
      });
      await expect(
        invoke("fs/unwatch", { watchId: result.watchId }),
      ).rejects.toThrow("not owned");
      await eden.runtime.effects.run(
        eden.runtime.volumes.register({
          id: "usb",
          label: "Mounted network share",
          kind: "network",
          rootPath: usbRoot,
        }),
      );
      await expect(
        invoke("fs/readdir", { location: { volume: "usb", path: "/" } }),
      ).resolves.toEqual([]);
      await expect(
        invoke("fs/watch", { location: { volume: "usb", path: "/" } }),
      ).rejects.toThrow("does not support watching");
    },
  );
});
