import type {
  FilePickerOpenEvent,
  FilePickerResult,
  Notification,
} from "@edenapp/types";
import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden } from "../../support/create-test-eden";

it("executes a native notification action to replace the busy file picker across services", async () => {
  const eden = await createTestEden();
  try {
    const providerId = "com.example.displays";
    const firstId = "com.example.first-opener";
    const secondId = "com.example.second-opener";
    const registry = eden.runtime.services.installedPackages;
    for (const id of [providerId, firstId, secondId])
      registry.register(
        testApp(id, {
          permissions:
            id === providerId
              ? ["notification/display", "file-picker/display"]
              : [],
        }),
      );
    const { user, caller } = await createTestCaller(eden, providerId, [
      "notification/display",
      "file-picker/display",
    ]);
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    async function launch(appId: string) {
      await eden.complete("process/launch", { appId });
      const view = eden.getAppView(appId);
      const viewId = view.id;
      const webContentsId = view.view.webContents.id;
      return {
        viewId,
        contents: view.view.webContents,
        caller: { ...caller, appId, webContentsId },
      };
    }
    const provider = await launch(providerId);
    const first = await launch(firstId);
    const second = await launch(secondId);
    await eden.execute(
      "event/subscribe",
      { eventName: "notification/added" },
      provider.caller,
    );
    await eden.execute(
      "event/subscribe",
      { eventName: "notification/removed" },
      provider.caller,
    );
    await eden.execute(
      "event/subscribe",
      { eventName: "file-picker/closed" },
      first.caller,
    );
    await eden.execute(
      "event/subscribe",
      { eventName: "file-picker/opened" },
      second.caller,
    );
    const events = <T>(type: string, contentsId: number): T[] =>
      eden.platform.effects.flatMap((effect) => {
        if (
          effect.type !== "message-sent" ||
          effect.channel !== "shell-message" ||
          effect.webContentsId !== contentsId
        )
          return [];
        const message = effect.args[0] as { type: string; payload: T };
        return message.type === type ? [message.payload] : [];
      });
    await eden.execute("notification/register-display", {}, provider.caller);
    await eden.execute("file-picker/register-display", {}, provider.caller);
    const opened = await eden.execute<{ requestId: string }>(
      "file-picker/open",
      { mode: "open" },
      first.caller,
    );
    const waiting = await eden.execute<{ requestId: string }>(
      "file-picker/open",
      { mode: "save", suggestedName: "report.txt" },
      second.caller,
    );
    const [{ notification }] = events<{ notification: Notification }>(
      "notification/added",
      provider.caller.webContentsId,
    );
    expect(notification.actions).toEqual([
      { id: "force-open-file-picker", label: "Force open" },
    ]);
    expect(events("file-picker/opened", second.caller.webContentsId)).toEqual(
      [],
    );
    const forced = new Promise<void>((resolve) => {
      const listener = (channel: string, message: { type: string }) => {
        if (
          channel !== "shell-message" ||
          message.type !== "file-picker/opened"
        )
          return;
        second.contents.removeListener("message-sent", listener);
        resolve();
      };
      second.contents.on("message-sent", listener);
    });
    // The toaster reports the click and then the dismissal without waiting;
    // Force open has already removed the notice by then.
    await expect(
      Promise.all([
        eden.execute(
          "notification/action-clicked",
          {
            notificationId: notification.id,
            actionId: "force-open-file-picker",
          },
          provider.caller,
        ),
        eden.execute(
          "notification/dismissed",
          { notificationId: notification.id, reason: "action" },
          provider.caller,
        ),
      ]),
    ).resolves.toEqual([{ success: true }, { success: false }]);
    expect(
      events("notification/removed", provider.caller.webContentsId),
    ).toEqual([{ id: notification.id }]);
    await forced;
    expect(
      events<FilePickerResult>(
        "file-picker/closed",
        first.caller.webContentsId,
      ),
    ).toEqual([{ requestId: opened.requestId, reason: "close" }]);
    expect(
      events<{ picker: FilePickerOpenEvent }>(
        "file-picker/opened",
        second.caller.webContentsId,
      ),
    ).toEqual([
      {
        picker: expect.objectContaining({
          requestId: waiting.requestId,
          mode: "save",
          suggestedName: "report.txt",
          opener: expect.objectContaining({
            appId: secondId,
            viewId: second.viewId,
          }),
        }),
      },
    ]);
  } finally {
    await eden.dispose();
  }
});
