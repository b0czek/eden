import * as Effect from "effect/Effect";
import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden } from "../../support/create-test-eden";

const displayApp = "app.settings-display";
const panelId = "vendor.updates";

it("opens a panel in the settings display app, launching it or asking the running app", async () => {
  const eden = await createTestEden({ autoStart: false });
  try {
    eden.runtime.settings.registerPanel(
      { id: panelId, title: { en: "Updates" } },
      { load: () => Effect.succeed({ sections: [] }) },
    );
    await eden.start();
    const { user } = await createTestCaller(eden, displayApp, [
      "settings/panels",
    ]);
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    eden.runtime.services.installedPackages.register(testApp(displayApp));
    eden.runtime.services.permissions.registerApp(displayApp, [
      "settings/panels",
    ]);

    await expect(
      eden.runtime.effects.run(eden.runtime.settings.openPanel("vendor.none")),
    ).rejects.toMatchObject({
      _tag: "SettingsPanelUnavailable",
      panelId: "vendor.none",
    });
    expect(
      eden.runtime.services.processes.getAppInstance(displayApp),
    ).toBeUndefined();

    await eden.runtime.effects.run(eden.runtime.settings.openPanel(panelId));
    const view = eden.getAppView(displayApp);
    expect(view.launchArgs).toEqual(["--panel", panelId]);

    const requested: unknown[] = [];
    view.view.webContents.on(
      "message-sent",
      (channel: string, message: { type: string; payload: unknown }) => {
        if (channel === "shell-message" && message.type.startsWith("settings/"))
          requested.push(message);
      },
    );
    await eden.executeFromView(view.view.webContents.id, "event/subscribe", {
      eventName: "settings/panel-requested",
    });
    await eden.runtime.effects.run(eden.runtime.settings.openPanel(panelId));
    expect(requested).toEqual([
      { type: "settings/panel-requested", payload: { panelId } },
    ]);
  } finally {
    await eden.dispose();
  }
});

it.each([
  { name: "a panel that needs a grant the session user lacks", login: true },
  { name: "a call with no one logged in", login: false },
])("refuses $name and launches nothing", async ({ login }) => {
  const eden = await createTestEden({ autoStart: false });
  try {
    eden.runtime.settings.registerPanel(
      { id: panelId, title: { en: "Updates" }, grant: "settings/updates" },
      { load: () => Effect.succeed({ sections: [] }) },
    );
    await eden.start();
    const { user } = await createTestCaller(
      eden,
      displayApp,
      ["settings/panels"],
      { role: "standard", grants: ["apps/launch/*"] },
    );
    if (login)
      await eden.runtime.effects.run(
        eden.runtime.sessions.login(user.username, "password"),
      );
    eden.runtime.services.installedPackages.register(testApp(displayApp));

    await expect(
      eden.runtime.effects.run(eden.runtime.settings.openPanel(panelId)),
    ).rejects.toMatchObject({ _tag: "SettingsPanelUnavailable", panelId });
    expect(
      eden.runtime.services.processes.getAppInstance(displayApp),
    ).toBeUndefined();
  } finally {
    await eden.dispose();
  }
});

describe("settings/open-panel", () => {
  const requester = "app.requester";

  async function startEden({
    grants,
    displayInstalled = true,
  }: {
    grants: string[];
    displayInstalled?: boolean;
  }) {
    const eden = await createTestEden({ autoStart: false });
    eden.runtime.settings.registerPanel(
      { id: panelId, title: { en: "Updates" } },
      { load: () => Effect.succeed({ sections: [] }) },
    );
    await eden.start();
    const { user } = await createTestCaller(eden, requester, [], {
      role: "standard",
      grants,
    });
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    if (displayInstalled) {
      eden.runtime.services.installedPackages.register(testApp(displayApp));
      eden.runtime.services.permissions.registerApp(displayApp, [
        "settings/panels",
      ]);
    }
    // The requester declares no permissions and calls from its own view.
    eden.runtime.services.installedPackages.register(testApp(requester));
    await eden.runtime.effects.run(
      eden.runtime.services.execution.provide(
        eden.runtime.services.processes.launchApp(requester),
        { principal: { kind: "user", profile: user } },
      ),
    );
    const requesterView = eden.getAppView(requester).view.webContents.id;
    const openPanel = (id: string) =>
      eden.executeFromView(requesterView, "settings/open-panel", {
        panelId: id,
      });
    return { eden, openPanel };
  }

  it("lets an app without permissions open a built-in panel the user can see", async () => {
    const { eden, openPanel } = await startEden({
      grants: ["apps/launch/*", "preset/appearance/manage"],
    });
    try {
      await expect(openPanel("eden.appearance")).resolves.toEqual({
        success: true,
      });
      expect(eden.getAppView(displayApp).launchArgs).toEqual([
        "--panel",
        "eden.appearance",
      ]);
    } finally {
      await eden.dispose();
    }
  });

  it.each([
    { name: "an unknown panel", id: "vendor.none" },
    {
      name: "a built-in panel the user lacks the grant for",
      id: "eden.daemons",
    },
  ])(
    "answers panel-unavailable for $name and launches nothing",
    async ({ id }) => {
      const { eden, openPanel } = await startEden({
        grants: ["apps/launch/*"],
      });
      try {
        await expect(openPanel(id)).resolves.toMatchObject({
          success: false,
          error: "panel-unavailable",
        });
        expect(
          eden.runtime.services.processes.getAppInstance(displayApp),
        ).toBeUndefined();
      } finally {
        await eden.dispose();
      }
    },
  );

  it("answers display-unavailable when no settings display app is installed", async () => {
    const { eden, openPanel } = await startEden({
      grants: ["apps/launch/*"],
      displayInstalled: false,
    });
    try {
      await expect(openPanel(panelId)).resolves.toMatchObject({
        success: false,
        error: "display-unavailable",
      });
    } finally {
      await eden.dispose();
    }
  });
});
