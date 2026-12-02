import * as fs from "node:fs/promises";
import * as path from "node:path";
import type {
  FilePickerOpenEvent,
  SettingsPanelActionResponse,
} from "@edenapp/types";
import * as Effect from "effect/Effect";
import type { SettingsPanelFile } from "../../../src/api/settings";
import { testApp } from "../../support/apps";
import { gate, tick } from "../../support/async";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const settingsId = "com.example.settings";
const pickerId = "com.example.picker";

describe("settings action file input", () => {
  let eden: TestEden;
  let usbRoot: string;
  let ejected: boolean;
  let handled: SettingsPanelFile[];
  let use: (realPath: string) => Effect.Effect<void, Error>;
  let settings: Awaited<ReturnType<typeof launch>>;
  let picker: Awaited<ReturnType<typeof launch>>;

  async function launch(
    appId: string,
    caller: Awaited<ReturnType<typeof createTestCaller>>["caller"],
  ) {
    await eden.complete("process/launch", { appId });
    const view = eden.getAppView(appId);
    return { ...caller, appId, webContentsId: view.view.webContents.id };
  }

  const openedPickers = () =>
    eden.platform.effects.flatMap((effect) => {
      if (
        effect.type !== "message-sent" ||
        effect.webContentsId !== picker.webContentsId
      )
        return [];
      const message = effect.args[0] as {
        type: string;
        payload: { picker: FilePickerOpenEvent };
      };
      return message.type === "file-picker/opened"
        ? [message.payload.picker]
        : [];
    });

  /** Taps the action, then picks `pickedPath` on the USB volume as the operator. */
  async function runAction(pickedPath: string) {
    const response = eden.execute<SettingsPanelActionResponse>(
      "settings/action",
      { panelId: "vendor.updates", actionId: "install" },
      settings,
    );
    while (openedPickers().length === 0) await tick();
    const [{ requestId }] = openedPickers();
    await eden.execute(
      "file-picker/resolve",
      {
        requestId,
        reason: "select",
        locations: [{ volume: "usb", path: pickedPath }],
      },
      picker,
    );
    return response;
  }

  beforeEach(async () => {
    eden = await createTestEden();
    handled = [];
    ejected = false;
    const registry = eden.runtime.services.installedPackages;
    registry.register(
      testApp(settingsId, { permissions: ["settings/panels"] }),
    );
    registry.register(
      testApp(pickerId, { permissions: ["file-picker/display"] }),
    );
    const { user, caller } = await createTestCaller(eden, pickerId, [
      "file-picker/display",
    ]);
    eden.runtime.services.permissions.registerApp(settingsId, [
      "settings/panels",
    ]);
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    picker = await launch(pickerId, caller);
    settings = await launch(settingsId, caller);
    await eden.execute(
      "event/subscribe",
      { eventName: "file-picker/opened" },
      picker,
    );
    await eden.execute("file-picker/register-display", {}, picker);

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

    eden.runtime.settings.registerPanel(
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
            if (file) handled.push(file);
            return file
              ? file.withPath((realPath) => use(realPath))
              : Effect.void;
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
    "keeps the picked file's volume mounted until the provider's work %s",
    async (_outcome, succeeds) => {
      const working = gate<string>();
      const finish = gate();
      use = (realPath) =>
        Effect.promise(async () => {
          working.release(realPath);
          await finish.promise;
        }).pipe(
          Effect.andThen(
            succeeds ? Effect.void : Effect.fail(new Error("invalid artifact")),
          ),
        );
      const response = runAction("/update.mender");
      expect(await working.promise).toBe(
        await fs.realpath(path.join(usbRoot, "update.mender")),
      );

      const eject = eden.runtime.effects.run(eden.runtime.volumes.eject("usb"));
      for (let i = 0; i < 20; i++) await tick();
      expect(ejected).toBe(false);

      finish.release();
      await expect(response).resolves.toMatchObject({ success: succeeds });
      await eject;
      expect(ejected).toBe(true);
    },
  );

  it("does not run the action with a picked file outside its extensions", async () => {
    use = () => Effect.void;
    await expect(runAction("/notes.txt")).resolves.toMatchObject({
      success: false,
      error: { code: "validation" },
    });
    expect(handled).toEqual([]);
  });

  it("does not resolve the picked file after its action has ended", async () => {
    use = () => Effect.void;
    await expect(runAction("/update.mender")).resolves.toMatchObject({
      success: true,
    });
    await expect(
      eden.runtime.effects.run(handled[0].withPath(() => Effect.void)),
    ).rejects.toThrow("has ended");
  });
});
