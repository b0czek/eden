import type { Notification, NotificationHistoryEntry } from "@edenapp/types";
import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const providerApp = "app.notification-display";
const sourceApp = "app.notification-source";
/** Holds the display permission but is not the registered provider. */
const otherDisplayApp = "app.notification-other-display";

type Message = { type: string; payload: unknown };

async function launch(eden: TestEden, appId: string, permissions: string[]) {
  eden.runtime.services.installedPackages.register(testApp(appId));
  eden.runtime.services.permissions.registerApp(appId, permissions);
  await eden.complete("process/launch", { appId });
  const contents = eden.getAppView(appId).view.webContents;
  const received: Message[] = [];
  contents.on("message-sent", (channel: string, message: Message) => {
    if (
      channel === "shell-message" &&
      message.type === "notification/history-changed"
    )
      received.push(message);
  });
  await eden.executeFromView(contents.id, "event/subscribe", {
    eventName: "notification/history-changed",
  });
  return { view: contents.id, received };
}

async function withDisplay(eden: TestEden) {
  const { user } = await createTestCaller(eden, providerApp, [
    "notification/display",
  ]);
  await eden.runtime.effects.run(
    eden.runtime.sessions.login(user.username, "password"),
  );
  const provider = await launch(eden, providerApp, ["notification/display"]);
  const source = await launch(eden, sourceApp, []);
  const other = await launch(eden, otherDisplayApp, ["notification/display"]);
  await eden.executeFromView(provider.view, "notification/register-display");
  const push = (title: string, actions?: Notification["actions"]) =>
    eden.executeFromView<Notification>(source.view, "notification/push", {
      title,
      message: `${title} message`,
      actions,
    });
  const dismiss = (notificationId: string, reason: string) =>
    eden.executeFromView(provider.view, "notification/dismissed", {
      notificationId,
      reason,
    });
  const history = () =>
    eden.executeFromView<NotificationHistoryEntry[]>(
      provider.view,
      "notification/history",
    );
  return { provider, source, other, push, dismiss, history };
}

it("keeps dismissed and timed-out notifications newest first without their actions", async () => {
  const eden = await createTestEden();
  try {
    const { provider, source, other, push, dismiss, history } =
      await withDisplay(eden);
    const saved = await push("Saved", [{ id: "open", label: "Open" }]);
    const synced = await push("Synced");
    await dismiss(saved.id, "dismissed");
    await dismiss(synced.id, "timeout");

    const entries = await history();
    expect(
      entries.map(({ notification, reason }) => [notification.id, reason]),
    ).toEqual([
      [synced.id, "timeout"],
      [saved.id, "dismissed"],
    ]);
    const { actions: _actions, ...savedWithoutActions } = saved;
    expect(entries[1].notification).toEqual(savedWithoutActions);
    for (const entry of entries)
      expect(entry.endedAt).toBeGreaterThanOrEqual(
        entry.notification.createdAt,
      );
    expect(provider.received.at(-1)).toEqual({
      type: "notification/history-changed",
      payload: { entries },
    });
    expect(source.received).toEqual([]);
    expect(other.received).toEqual([]);
  } finally {
    await eden.dispose();
  }
});

it("sends the history to a display provider that restarts in the same session", async () => {
  const eden = await createTestEden();
  try {
    const { push, dismiss, history } = await withDisplay(eden);
    const missed = await push("Missed");
    await dismiss(missed.id, "timeout");
    const entries = await history();

    await eden.complete("process/stop", { appId: providerApp });
    const restarted = await launch(eden, providerApp, ["notification/display"]);
    await eden.executeFromView(restarted.view, "notification/register-display");

    expect(entries.map(({ notification }) => notification.id)).toEqual([
      missed.id,
    ]);
    expect(restarted.received).toEqual([
      { type: "notification/history-changed", payload: { entries } },
    ]);
  } finally {
    await eden.dispose();
  }
});

it("leaves out notifications that ended through an action or a removal", async () => {
  const eden = await createTestEden();
  try {
    const { provider, push, dismiss, history } = await withDisplay(eden);
    const acted = await push("Update", [{ id: "install", label: "Install" }]);
    await dismiss(acted.id, "action");
    const { id: removed } = await eden.runtime.effects.run(
      eden.runtime.notifications.push({ title: "Copying", message: "1 file" }),
    );
    eden.runtime.notifications.remove(removed);

    expect(await history()).toEqual([]);
    expect(provider.received).toEqual([]);
  } finally {
    await eden.dispose();
  }
});

it("drops the oldest entry when the history is full", async () => {
  const eden = await createTestEden();
  try {
    const { push, dismiss, history } = await withDisplay(eden);
    const ids: string[] = [];
    for (let index = 1; index <= 51; index++) {
      const { id } = await push(`Notice ${index}`);
      ids.push(id);
      await dismiss(id, "timeout");
    }

    const entries = await history();
    expect(entries).toHaveLength(50);
    expect(entries[0].notification.id).toBe(ids[50]);
    expect(entries.at(-1)?.notification.id).toBe(ids[1]);
    expect(entries.map(({ notification }) => notification.id)).not.toContain(
      ids[0],
    );
  } finally {
    await eden.dispose();
  }
});

it("removes one entry or all entries and tells only the provider", async () => {
  const eden = await createTestEden();
  try {
    const { provider, source, other, push, dismiss, history } =
      await withDisplay(eden);
    const first = await push("First");
    const second = await push("Second");
    await dismiss(first.id, "dismissed");
    await dismiss(second.id, "dismissed");

    await expect(
      eden.executeFromView(provider.view, "notification/history-remove", {
        notificationId: first.id,
      }),
    ).resolves.toEqual({ success: true });
    await expect(
      eden.executeFromView(provider.view, "notification/history-remove", {
        notificationId: first.id,
      }),
    ).resolves.toEqual({ success: false });
    const remaining = await history();
    expect(remaining.map(({ notification }) => notification.id)).toEqual([
      second.id,
    ]);
    expect(provider.received.at(-1)).toEqual({
      type: "notification/history-changed",
      payload: { entries: remaining },
    });

    await eden.executeFromView(provider.view, "notification/history-clear");
    expect(await history()).toEqual([]);
    expect(provider.received.at(-1)).toEqual({
      type: "notification/history-changed",
      payload: { entries: [] },
    });
    expect(source.received).toEqual([]);
    expect(other.received).toEqual([]);
  } finally {
    await eden.dispose();
  }
});

it("rejects history commands from callers that are not the display provider", async () => {
  const eden = await createTestEden();
  try {
    const { source, other, push, dismiss, history } = await withDisplay(eden);
    const kept = await push("Kept");
    await dismiss(kept.id, "dismissed");

    for (const [command, args] of [
      ["notification/history", {}],
      ["notification/history-remove", { notificationId: kept.id }],
      ["notification/history-clear", {}],
    ] as const) {
      await expect(
        eden.executeFromView(source.view, command, args),
      ).rejects.toThrow("Permission denied");
      await expect(
        eden.executeFromView(other.view, command, args),
      ).rejects.toThrow("Only the notification display provider");
    }
    expect(
      (await history()).map(({ notification }) => notification.id),
    ).toEqual([kept.id]);
  } finally {
    await eden.dispose();
  }
});

it("does not show the history of one user to the next user", async () => {
  const eden = await createTestEden();
  try {
    const { push, dismiss } = await withDisplay(eden);
    const private_ = await push("Private");
    await dismiss(private_.id, "dismissed");

    await eden.runtime.effects.run(eden.runtime.services.sessions.logout());
    const next = await eden.runtime.effects.run(
      eden.runtime.users.create({
        username: "next",
        name: "Next",
        password: "password",
        grants: ["*"],
      }),
    );
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(next.username, "password"),
    );
    const provider = await launch(eden, providerApp, ["notification/display"]);
    await eden.executeFromView(provider.view, "notification/register-display");

    await expect(
      eden.executeFromView(provider.view, "notification/history"),
    ).resolves.toEqual([]);
    expect(provider.received).toEqual([]);
  } finally {
    await eden.dispose();
  }
});
