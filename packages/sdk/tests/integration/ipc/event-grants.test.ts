import type { ShortcutTrigger } from "@edenapp/types";
import { testApp } from "../../support/apps";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const trigger: ShortcutTrigger = { source: "keyboard", key: "alt+h" };

describe("event permissions unlocked by user grants", () => {
  let eden: TestEden;
  afterEach(async () => {
    await eden?.dispose();
  });

  it("delivers a grant-gated event only while the session user holds the grant", async () => {
    eden = await createTestEden();
    const editor = testApp("app.editor", {
      actions: [{ id: "run", label: "Run", defaultKeys: ["ctrl+r"] }],
    });
    const outsider = testApp("app.outsider");
    for (const app of [editor, outsider]) {
      eden.runtime.services.installedPackages.register({
        ...app,
        window: {
          mode: "floating",
          injections: { css: "none", appFrame: "none" },
        },
      });
    }
    const permissions = eden.runtime.services.permissions;
    permissions.registerApp(
      editor.id,
      [],
      [
        {
          scope: "app",
          id: "bindings",
          label: "Bindings",
          permissions: ["shortcut/read", "shortcut/manage"],
        },
      ],
    );
    const user = await eden.runtime.effects.run(
      eden.runtime.users.create({
        username: "operator",
        name: "Operator",
        password: "password",
        grants: ["apps/launch/*", "app/app.editor/bindings"],
      }),
    );
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    for (const app of [editor, outsider])
      await eden.complete("process/launch", { appId: app.id });
    const contentsId = (appId: string) =>
      eden.getAppView(appId).view.webContents.id;
    const deliveries = () =>
      eden.platform.effects.filter(
        (effect) =>
          effect.type === "message-sent" &&
          effect.channel === "shell-message" &&
          effect.webContentsId === contentsId(editor.id) &&
          (effect.args[0] as { type: string }).type === "shortcut/changed",
      ).length;
    const bind = () =>
      eden.executeFromView(contentsId(editor.id), "shortcut/set", {
        trigger,
        actionId: "app.editor/run",
      });

    await eden.executeFromView(contentsId(editor.id), "event/subscribe", {
      eventName: "shortcut/changed",
    });
    await bind();
    expect(deliveries()).toBe(1);

    await expect(
      eden.executeFromView(contentsId(outsider.id), "event/subscribe", {
        eventName: "shortcut/changed",
      }),
    ).rejects.toThrow("Permission denied");

    await eden.runtime.effects.run(
      eden.runtime.users.update({
        username: user.username,
        grants: ["apps/launch/*"],
      }),
    );
    permissions.registerApp("app.manager", ["shortcut/manage"]);
    await eden.execute(
      "shortcut/clear",
      { trigger },
      { appId: "app.manager", principal: { kind: "system" } },
    );
    expect(deliveries()).toBe(1);
  });
});
