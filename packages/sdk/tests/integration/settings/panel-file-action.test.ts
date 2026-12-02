import * as fs from "node:fs/promises";
import * as path from "node:path";
import type {
  SettingsPanelActionResponse,
  SettingsPanelRegistration,
} from "@edenapp/types";
import * as Effect from "effect/Effect";
import type { SettingsPanelFile } from "../../../src/api/settings";
import { testApp } from "../../support/apps";
import { gate } from "../../support/async";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const settingsId = "com.example.settings";

describe("settings action file input", () => {
  let eden: TestEden;
  let usbRoot: string;
  let ejected: boolean;
  /** Whether the forked work's cleanup had ended when the host ejected. */
  let cleanedAtEject: boolean | undefined;
  let cleaned: () => boolean;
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

  /** Starts an eject and waits until it waits for the volume's leases. */
  async function startEject() {
    const draining = gate();
    const off = eden.runtime.operations.onChanged((snapshot) => {
      if (snapshot.phase === "draining-volume-io") draining.release();
    });
    const eject = eden.runtime.effects.run(eden.runtime.volumes.eject("usb"));
    await draining.promise;
    off();
    return { eject };
  }

  beforeEach(async () => {
    eden = await createTestEden();
    handled = [];
    ejected = false;
    cleanedAtEject = undefined;
    cleaned = () => false;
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
              cleanedAtEject = cleaned();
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

  it("keeps the file's volume mounted until the provider's work ends", async () => {
    const working = gate<string>();
    const finish = gate();
    act = (file) =>
      file.withPath((realPath) =>
        Effect.promise(async () => {
          working.release(realPath);
          await finish.promise;
        }),
      );
    const response = runAction("/update.mender");
    expect(await working.promise).toBe(
      await fs.realpath(path.join(usbRoot, "update.mender")),
    );

    const { eject } = await startEject();
    expect(ejected).toBe(false);

    finish.release();
    await expect(response).resolves.toMatchObject({ success: true });
    await eject;
    expect(ejected).toBe(true);
  });

  it("interrupts only the forked work when the registration is released, then ends its lease", async () => {
    const working = gate();
    let done = false;
    cleaned = () => done;
    let forked: Promise<string> | undefined;
    act = (file) =>
      Effect.sync(() => {
        forked = eden.runtime.effects.run(
          file
            .withPath(() =>
              Effect.sync(() => working.release()).pipe(
                Effect.andThen(Effect.never),
                Effect.onInterrupt(() =>
                  Effect.promise(async () => {
                    // Cleanup that outlasts a host eject if the lease ended early.
                    await new Promise((resolve) => setTimeout(resolve, 10));
                    done = true;
                  }),
                ),
              ),
            )
            .pipe(
              Effect.as("completed"),
              Effect.catchTag("SettingsPanelFileReleased", () =>
                Effect.succeed("released"),
              ),
            ),
        );
      });
    await expect(runAction("/update.mender")).resolves.toMatchObject({
      success: true,
    });
    await working.promise;
    const { eject } = await startEject();

    registration.unregister();
    await expect(forked).resolves.toBe("released");
    await eject;
    expect(cleanedAtEject).toBe(true);
  });

  it("does not run the action with a link to a file outside the volume", async () => {
    act = () => Effect.void;
    const outside = path.join(eden.paths.root, "outside.mender");
    await fs.writeFile(outside, "artifact");
    await fs.symlink(outside, path.join(usbRoot, "outside.mender"));
    await expect(runAction("/outside.mender")).resolves.toMatchObject({
      success: false,
      error: { code: "validation" },
    });
    expect(handled).toEqual([]);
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
