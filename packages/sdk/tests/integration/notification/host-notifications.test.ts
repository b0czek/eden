import type { Notification } from "@edenapp/types";
import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const providerApp = "app.notification-display";

async function withDisplay(eden: TestEden) {
  const { user } = await createTestCaller(eden, providerApp, [
    "notification/display",
  ]);
  await eden.runtime.effects.run(
    eden.runtime.sessions.login(user.username, "password"),
  );
  eden.runtime.services.installedPackages.register(testApp(providerApp));
  eden.runtime.services.permissions.registerApp(providerApp, [
    "notification/display",
  ]);
  await eden.complete("process/launch", { appId: providerApp });
  const contents = eden.getAppView(providerApp).view.webContents;
  const received: Array<{ type: string; payload: unknown }> = [];
  contents.on(
    "message-sent",
    (channel: string, message: { type: string; payload: unknown }) => {
      if (
        channel === "shell-message" &&
        message.type.startsWith("notification/")
      )
        received.push(message);
    },
  );
  for (const eventName of ["notification/added", "notification/removed"])
    await eden.executeFromView(contents.id, "event/subscribe", { eventName });
  await eden.executeFromView(contents.id, "notification/register-display");
  return { provider: contents.id, received };
}

it("shows host notifications in the session locale and reports the clicked action", async () => {
  const eden = await createTestEden();
  try {
    const { provider, received } = await withDisplay(eden);
    await eden.runtime.effects.run(
      eden.runtime.services.settings.set("com.eden", "general.locale", "pl"),
    );
    const clicked: string[] = [];
    const { id } = await eden.runtime.effects.run(
      eden.runtime.notifications.push({
        title: { en: "Update ready", pl: "Aktualizacja gotowa" },
        message: "1.2.0",
        actions: [
          { id: "open", label: { en: "Open", pl: "Otwórz" } },
          { id: "later", label: { en: "Later" } },
        ],
        onAction: (actionId) => clicked.push(actionId),
      }),
    );
    const [added] = received as Array<{
      payload: { notification: Notification };
    }>;
    expect(added.payload.notification).toMatchObject({
      id,
      title: "Aktualizacja gotowa",
      message: "1.2.0",
      actions: [
        { id: "open", label: "Otwórz" },
        { id: "later", label: "Later" },
      ],
    });
    expect(added.payload.notification.timeout).toBeUndefined();
    await eden.executeFromView(provider, "notification/action-clicked", {
      notificationId: id,
      actionId: "later",
    });
    expect(clicked).toEqual(["later"]);
  } finally {
    await eden.dispose();
  }
});

it("removes a host notification from the display and ignores unknown IDs", async () => {
  const eden = await createTestEden();
  try {
    const { received } = await withDisplay(eden);
    const { id } = await eden.runtime.effects.run(
      eden.runtime.notifications.push({ title: "Update", message: "Ready" }),
    );
    eden.runtime.notifications.remove(id);
    eden.runtime.notifications.remove(id);
    eden.runtime.notifications.remove("missing");
    expect(received.map(({ type }) => type)).toEqual([
      "notification/added",
      "notification/removed",
    ]);
    expect(received[1].payload).toEqual({ id });
  } finally {
    await eden.dispose();
  }
});
