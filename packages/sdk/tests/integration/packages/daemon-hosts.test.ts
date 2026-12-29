import * as fs from "node:fs/promises";
import * as path from "node:path";
import { bundle } from "@edenapp/genesis";
import type {
  AppManifest,
  DlcManifest,
  InstalledPackageInfo,
  PackageInfo,
} from "@edenapp/types";
import { tick } from "../../support/async";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const host: AppManifest = {
  id: "com.example.host-daemon",
  name: "Host daemon",
  version: "1.0.0",
  backend: { entry: "backend.js" },
  dlc: { extensionPoints: [{ id: "macros", version: "1.0.0" }] },
};
const dlc = (id: string, version = "1.0.0", requires = "^1.0.0") =>
  ({
    kind: "dlc",
    id,
    name: id,
    version,
    hostAppId: host.id,
    contributions: [{ extensionPoint: "macros", requires }],
  }) satisfies DlcManifest;

describe("DLC changes of a daemon host", () => {
  let eden: TestEden;
  /** Answers for each backend that Eden starts, until the test ends. */
  let answering: Promise<void>;
  let ended: boolean;

  beforeEach(async () => {
    eden = await createTestEden();
    ended = false;
    answering = answerBackends();
    await eden.runtime.effects.run(
      eden.runtime.packages.install(
        await archive(host, { "backend.js": "export {};" }),
      ),
    );
    const { username } = await eden.runtime.effects.run(
      eden.runtime.users.create({ name: "Daemon", password: "password" }),
    );
    await eden.runtime.effects.run(
      eden.runtime.daemons.updateDefinition({
        appId: host.id,
        enabled: false,
        runAs: { kind: "user", username },
        restart: "on-failure",
      }),
    );
  });

  afterEach(async () => {
    ended = true;
    await answering;
    await eden.dispose();
  });

  async function answerBackends() {
    const answered = new Set<number>();
    while (!ended) {
      const pid = backendPid();
      if (pid !== undefined && !answered.has(pid)) {
        answered.add(pid);
        eden.getBackendProcess(host.id).emit("message", {
          type: "backend-ready",
        });
      }
      await tick();
    }
  }

  const backendPid = () =>
    eden.runtime.services.backends.getBackend(host.id)?.pid;
  const isRunning = () =>
    eden.runtime.services.processes.getAppInstance(host.id) !== undefined;
  const start = () =>
    eden.runtime.effects.run(eden.runtime.daemons.start(host.id));
  const install = async (source: string, replace = false) =>
    eden.runtime.effects.run(
      eden.runtime.packages.install(source, { replace }),
    );
  const uninstall = (id: string) =>
    eden.runtime.effects.run(eden.runtime.packages.uninstall(id));
  const installedDlcs = () =>
    (eden.runtime.packages.get(host.id) as InstalledPackageInfo).dlcs.map(
      ({ manifest }) => `${manifest.id}@${manifest.version}`,
    );

  async function archive(
    manifest: AppManifest | DlcManifest,
    files: Record<string, string> = {},
  ) {
    const source = await fs.mkdtemp(
      path.join(eden.paths.homeDirectory, "source-"),
    );
    for (const [name, content] of Object.entries({
      "manifest.json": JSON.stringify(manifest),
      ...files,
    }))
      await fs.writeFile(path.join(source, name), content);
    const outputPath = `${source}.edenite`;
    const result = await bundle({ appDirectory: source, outputPath });
    if (!result.success) throw new Error(result.error);
    return outputPath;
  }

  /** Whether the host ran at the moment each package change took effect. */
  function hostDuringChanges() {
    const running: boolean[] = [];
    eden.runtime.packages.onChanged(() => running.push(isRunning()));
    return running;
  }

  it("starts the running host again after each kind of change", async () => {
    await start();
    const running = hostDuringChanges();
    const pids = [backendPid()];
    const changed = async (change: Promise<unknown>, dlcs: string[]) => {
      await change;
      expect(installedDlcs()).toEqual(dlcs);
      expect(isRunning()).toBe(true);
      pids.push(backendPid());
    };
    await changed(install(await archive(dlc("com.example.bore"))), [
      "com.example.bore@1.0.0",
    ]);
    await changed(
      install(await archive(dlc("com.example.bore", "2.0.0")), true),
      ["com.example.bore@2.0.0"],
    );
    await changed(uninstall("com.example.bore"), []);
    expect(running).toEqual([false, false, false]);
    expect(new Set(pids).size).toBe(4);
  });

  it("starts the running host again after a change that fails", async () => {
    await start();
    const pid = backendPid();
    const broken = await archive(dlc("com.example.bore"));
    const bytes = await fs.readFile(broken);
    bytes[bytes.length - 1] ^= 0xff;
    await fs.writeFile(broken, bytes);
    await expect(install(broken)).rejects.toThrow();
    expect(installedDlcs()).toEqual([]);
    expect(isRunning()).toBe(true);
    expect(backendPid()).not.toBe(pid);
  });

  it("leaves the host running when it refuses a change", async () => {
    await start();
    await install(await archive(dlc("com.example.bore")));
    const pid = backendPid();
    await expect(
      install(await archive(dlc("com.example.thread", "1.0.0", "^2.0.0"))),
    ).rejects.toThrow("incompatible");
    await expect(
      install(await archive(dlc("com.example.bore", "2.0.0"))),
    ).rejects.toThrow("confirmation");
    expect(backendPid()).toBe(pid);
  });

  it.each([
    ["while its DLCs change", "inactive"],
    ["while it starts again", "starting"],
  ])("leaves a host stopped that is stopped %s", async (_, state) => {
    await start();
    const source = await archive(dlc("com.example.bore"));
    let stopped: Promise<void> | undefined;
    eden.runtime.daemons.onChanged((status) => {
      if (status.state === state)
        stopped ??= eden.runtime.effects.run(
          eden.runtime.daemons.stop(host.id),
        );
    });
    await install(source);
    expect(stopped).toBeDefined();
    await stopped;
    expect(installedDlcs()).toEqual(["com.example.bore@1.0.0"]);
    expect(isRunning()).toBe(false);
  });

  it("does not start a host that was stopped", async () => {
    await install(await archive(dlc("com.example.bore")));
    expect(installedDlcs()).toEqual(["com.example.bore@1.0.0"]);
    expect(isRunning()).toBe(false);
  });

  it("tells before the change that the host restarts", async () => {
    const source = await archive(dlc("com.example.bore"));
    const inspect = async () =>
      (
        (await eden.runtime.effects.run(
          eden.runtime.packages.inspect(source),
        )) as PackageInfo
      ).preview;
    expect(await inspect()).toMatchObject({
      hostRunning: false,
      hostRestarts: false,
    });
    await start();
    expect(await inspect()).toMatchObject({
      hostRunning: true,
      hostRestarts: true,
    });
  });
});
