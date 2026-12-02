import * as fs from "node:fs/promises";
import * as path from "node:path";
import type {
  SettingsPanelActionResponse,
  SettingsPanelRegistration,
} from "@edenapp/types";
import * as Effect from "effect/Effect";
import type { SettingsPanelFile } from "../../../src/api/settings";
import { testApp } from "../../support/apps";
import { gate, tick } from "../../support/async";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const settingsId = "com.example.settings";

describe("settings action file input", () => {
  let eden: TestEden;
  let usbRoot: string;
  let ejected: boolean;
  let handled: SettingsPanelFile[];
  let act: (file: SettingsPanelFile) => Effect.Effect<void, Error>;
  let registration: SettingsPanelRegistration;
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];

  const runAction = (filePath: string) =>
    eden.execute<SettingsPanelActionResponse>(
      "settings/action",
      {
        panelId: "vendor.updates",
        actionId: "install",
        invocation: { file: { volume: "usb", path: filePath } },
      },
      caller,
    );

  /** Starts an eject and reports whether it is still waiting for leases. */
  async function startEject() {
    const eject = eden.runtime.effects.run(eden.runtime.volumes.eject("usb"));
    for (let i = 0; i < 20; i++) await tick();
    return { waiting: !ejected, eject };
  }

  /** Work that holds the file's path until `finish` is released. */
  function blockingUse(succeeds = true) {
    const working = gate<string>();
    const finish = gate();
    const use = (realPath: string) =>
      Effect.promise(async () => {
        working.release(realPath);
        await finish.promise;
      }).pipe(
        Effect.andThen(
          succeeds ? Effect.void : Effect.fail(new Error("invalid artifact")),
        ),
      );
    return { working, finish, use };
  }

  beforeEach(async () => {
    eden = await createTestEden();
    handled = [];
    ejected = false;
    eden.runtime.services.installedPackages.register(
      testApp(settingsId, { permissions: ["settings/panels"] }),
    );
    ({ caller } = await createTestCaller(eden, settingsId, [
      "settings/panels",
    ]));
    caller = { ...caller, appId: settingsId };
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(
        caller.principal.profile.username,
        "password",
      ),
    );

    usbRoot = path.join(eden.paths.root, "usb");
    await fs.mkdir(usbRoot);
    await fs.writeFile(path.join(usbRoot, "update.mender"), "artifact");
    await fs.writeFile(path.join(usbRoot, "notes.txt"), "notes");
    await eden.runtime.effects.run(
      eden.runtime.volumes.register(
        { id: "usb", label: "USB", kind: "removable", rootPath: usbRoot },
        {
          eject: () =>
            Effect.sync(() => {
              ejected = true;
            }),
        },
      ),
    );

    registration = eden.runtime.settings.registerPanel(
      {
        id: "vendor.updates",
        title: "Updates",
        actions: [
          { id: "install", label: "Install", file: { extensions: ["mender"] } },
        ],
      },
      {
        load: () => Effect.succeed({ sections: [] }),
        actions: {
          install: ({ file }) => {
            if (!file) return Effect.void;
            handled.push(file);
            return act(file);
          },
        },
      },
    );
  });

  afterEach(async () => {
    await eden?.dispose();
  });

  it.each([
    ["succeeds", true],
    ["fails", false],
  ])(
    "keeps the file's volume mounted until the provider's work %s",
    async (_outcome, succeeds) => {
      const { working, finish, use } = blockingUse(succeeds);
      act = (file) => file.withPath(use);
      const response = runAction("/update.mender");
      expect(await working.promise).toBe(
        await fs.realpath(path.join(usbRoot, "update.mender")),
      );

      const { waiting, eject } = await startEject();
      expect(waiting).toBe(true);

      finish.release();
      await expect(response).resolves.toMatchObject({ success: succeeds });
      await eject;
      expect(ejected).toBe(true);
    },
  );

  it("ends a lease held by forked work when the registration is released", async () => {
    const { working, finish, use } = blockingUse();
    let forked: Promise<void> | undefined;
    act = (file) =>
      Effect.sync(() => {
        forked = eden.runtime.effects.run(file.withPath(use));
      });
    await expect(runAction("/update.mender")).resolves.toMatchObject({
      success: true,
    });
    await working.promise;

    const { waiting, eject } = await startEject();
    expect(waiting).toBe(true);

    registration.unregister();
    await eject;
    expect(ejected).toBe(true);
    finish.release();
    await forked;
  });

  it("does not run the action with a file outside its extensions", async () => {
    act = () => Effect.void;
    await expect(runAction("/notes.txt")).resolves.toMatchObject({
      success: false,
      error: { code: "validation" },
    });
    expect(handled).toEqual([]);
  });
});
