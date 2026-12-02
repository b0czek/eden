import type { SettingsPanelResponse } from "@edenapp/types";
import * as Effect from "effect/Effect";
import { testApp } from "../../support/apps";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

describe("SettingsPanels integration", () => {
  let eden: TestEden;

  afterEach(async () => {
    jest.useRealTimers();
    await eden?.dispose();
  });

  it("returns an action's response to the renderer after the IPC deadline", async () => {
    eden = await createTestEden();
    const user = await eden.runtime.effects.run(
      eden.runtime.users.create({
        username: "operator",
        name: "Operator",
        password: "password",
        grants: ["*"],
      }),
    );
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    const app = testApp("com.example.settings", {
      permissions: ["settings/panels"],
    });
    eden.runtime.services.installedPackages.register(app);
    eden.runtime.services.permissions.registerApp(app.id, app.permissions);
    await eden.complete("process/launch", { appId: app.id });
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const registration = eden.runtime.settings.registerPanel(
      { id: "vendor.updates", title: "Updates", actions: [{ id: "install" }] },
      {
        load: () => Effect.succeed({ sections: [] }),
        actions: { install: () => Effect.promise(() => finished) },
      },
    );
    jest.useFakeTimers({ doNotFake: ["queueMicrotask", "setImmediate"] });

    const response = eden.executeFromView(
      eden.getAppView(app.id).view.webContents.id,
      "settings/action",
      { panelId: registration.panelId, actionId: "install" },
      { waitForCompletion: true },
    );
    const settled = expect(response).resolves.toEqual({ success: true });
    await jest.advanceTimersByTimeAsync(60_000);
    finish();
    await settled;
  });

  it("runs built-in actions through real domain managers and persistence", async () => {
    eden = await createTestEden();
    const user = await eden.runtime.effects.run(
      eden.runtime.users.create({
        username: "settings-user",
        name: "Settings User",
        password: "password",
        grants: ["preset/appearance/manage", "preset/package/manage"],
      }),
    );
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );

    const panels = eden.runtime.services.settingsPanels;
    await eden.runtime.effects.run(
      panels.invokeAction("eden.appearance", "set-wallpaper", {
        value: { wallpaper: { type: "preset", id: "midnight" } },
      }),
    );
    await eden.runtime.effects.run(
      panels.invokeAction("eden.apps", "set-autostart", {
        params: { appId: "com.example.autostart" },
        value: true,
      }),
    );

    expect(eden.runtime.appearance.getWallpaper()).toMatchObject({
      id: "midnight",
      value: "#1a1b26",
    });
    const settings = eden.runtime.services.settings;
    expect(
      await eden.runtime.effects.run(
        settings.get("com.eden", "appearance.wallpaper"),
      ),
    ).toBe(JSON.stringify({ type: "preset", id: "midnight" }));
    expect(
      await eden.runtime.effects.run(
        settings.get("com.eden", "autostart.com.example.autostart"),
      ),
    ).toBe("true");
  });

  it("exposes a dynamic host collection through the real settings boundary", async () => {
    eden = await createTestEden();
    const user = await eden.runtime.effects.run(
      eden.runtime.users.create({
        username: "panel-user",
        name: "Panel User",
        password: "password",
        grants: ["panels/devices"],
      }),
    );
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    let items = ["one", "two"];
    const registration = eden.runtime.settings.registerPanel(
      {
        id: "vendor.devices",
        title: "Devices",
        grant: "panels/devices",
        actions: [
          {
            id: "remove",
            params: {
              type: "object",
              required: true,
              properties: { deviceId: { type: "string", required: true } },
              additionalProperties: false,
            },
          },
        ],
      },
      {
        load: () =>
          Effect.try({
            try: () => ({
              sections: [
                {
                  id: "devices",
                  nodes: [
                    {
                      kind: "collection" as const,
                      id: "devices",
                      label: "Devices",
                      items: items.map((id) => ({
                        id,
                        title: id,
                        nodes: [
                          {
                            kind: "button" as const,
                            id: "remove",
                            label: "Remove",
                            action: {
                              actionId: "remove",
                              params: { deviceId: id },
                            },
                          },
                        ],
                      })),
                    },
                  ],
                },
              ],
            }),
            catch: (error) =>
              error instanceof Error ? error : new Error(String(error)),
          }),
        actions: {
          remove: ({ params }) => {
            return Effect.try({
              try: () => {
                items = items.filter((id) => id !== params?.deviceId);
              },
              catch: (error) =>
                error instanceof Error ? error : new Error(String(error)),
            });
          },
        },
      },
    );

    await expect(
      eden.execute<{ panels: { id: string }[] }>("settings/panels"),
    ).resolves.toMatchObject({
      panels: expect.arrayContaining([
        expect.objectContaining({ id: registration.panelId }),
      ]),
    });
    const before = await eden.execute<SettingsPanelResponse>("settings/panel", {
      panelId: registration.panelId,
    });
    expect(before.panel).toMatchObject({
      renderer: "generic",
      view: {
        sections: [{ nodes: [{ items: [{ id: "one" }, { id: "two" }] }] }],
      },
    });
    await expect(
      eden.runtime.effects.run(
        eden.runtime.services.settingsPanels.invokeAction(
          registration.panelId,
          "remove",
          { params: { deviceId: "one" } },
        ),
      ),
    ).resolves.toEqual({ success: true });
    registration.invalidate();
    const after = await eden.execute<SettingsPanelResponse>("settings/panel", {
      panelId: registration.panelId,
    });
    expect(after.panel).toMatchObject({
      view: { sections: [{ nodes: [{ items: [{ id: "two" }] }] }] },
    });
  });
});
