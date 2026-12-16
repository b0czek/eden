import type {
  ActionInfo,
  AppActionDeclaration,
  Notification,
} from "@edenapp/types";
import type { ShortcutSignal } from "../../../src/desktop/shortcuts/resolver";
import { testApp } from "../../support/apps";
import { tick } from "../../support/async";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const DISPLAY = "app.toaster";
const trigger = { source: "keyboard", key: "Ctrl+R" };
const signal = (type: ShortcutSignal["type"], actionId: string) => ({
  type,
  actionId,
  trigger,
});

async function until(condition: () => boolean) {
  for (let attempt = 0; attempt < 200 && !condition(); attempt++) await tick();
  if (!condition()) throw new Error("Condition was not met");
}

async function scenario() {
  const eden = await createTestEden();
  const { user, caller } = await createTestCaller(eden, DISPLAY, [
    "notification/display",
    "action/read",
  ]);
  await eden.runtime.effects.run(
    eden.runtime.sessions.login(user.username, "password"),
  );
  const packages = eden.runtime.services.installedPackages;

  function install(
    appId: string,
    actions: AppActionDeclaration[],
    backend = false,
  ) {
    packages.register(
      testApp(appId, {
        actions,
        ...(backend
          ? { frontend: undefined, backend: { entry: "backend.js" } }
          : {}),
      }),
    );
    eden.runtime.services.permissions.registerApp(appId, []);
  }

  /** The payloads of one event type that a view received. */
  const received = <T>(type: string, contentsId: number): T[] =>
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

  /** Subscribe a running app's view to action events. */
  async function listen(appId: string) {
    const contents = eden.getAppView(appId).view.webContents.id;
    for (const eventName of ["action/pressed", "action/released"])
      await eden.executeFromView(contents, "event/subscribe", { eventName });
    return {
      contents,
      run: (command: string, args: unknown) =>
        eden.executeFromView(contents, command, args),
      /** Action events in arrival order. */
      events: () =>
        eden.platform.effects.flatMap((effect) => {
          if (
            effect.type !== "message-sent" ||
            effect.webContentsId !== contents
          )
            return [];
          const message = effect.args[0] as { type: string; payload: unknown };
          return message.type.startsWith("action/")
            ? [{ type: message.type, payload: message.payload }]
            : [];
        }),
    };
  }

  packages.register(testApp(DISPLAY));
  await eden.complete("process/launch", { appId: DISPLAY });
  const display = eden.getAppView(DISPLAY).view.webContents.id;
  const displayCaller = { ...caller, webContentsId: display };
  await eden.execute(
    "event/subscribe",
    { eventName: "notification/added" },
    displayCaller,
  );
  await eden.execute("notification/register-display", {}, displayCaller);

  const toasts = () =>
    received<{ notification: Notification }>("notification/added", display).map(
      ({ notification }) => ({
        type: notification.type,
        title: notification.title,
        message: notification.message,
      }),
    );
  const dispatch = (...signals: ShortcutSignal[]) =>
    eden.runtime.services.shortcutDispatcher.dispatch(signals);

  /** The availability that `action/list` reports for each action. */
  const listed = async () =>
    (await eden.execute<ActionInfo[]>("action/list", {}, displayCaller))
      .filter(({ owner }) => owner.appId !== "eden")
      .map(({ id, available, reason }) => ({ id, available, reason }));

  return { eden, install, listen, toasts, dispatch, listed };
}

describe("action delivery", () => {
  let s: Awaited<ReturnType<typeof scenario>>;
  let eden: TestEden;
  beforeEach(async () => {
    s = await scenario();
    eden = s.eden;
  });
  afterEach(async () => {
    await eden.dispose();
  });

  it("sends presses and releases only to the owner's registered handler", async () => {
    s.install("app.mill", [{ id: "cycle-start", label: "Cycle start" }]);
    s.install("app.other", [{ id: "other", label: "Other" }]);
    await eden.complete("process/launch", { appId: "app.mill" });
    await eden.complete("process/launch", { appId: "app.other" });
    const mill = await s.listen("app.mill");
    const other = await s.listen("app.other");

    // An app handles only actions that its own manifest declares.
    await expect(
      other.run("action/register", { id: "cycle-start" }),
    ).rejects.toThrow("does not declare");
    await mill.run("action/register", { id: "cycle-start" });

    s.dispatch(
      signal("pressed", "app.mill/cycle-start"),
      signal("released", "app.mill/cycle-start"),
    );
    expect(mill.events()).toEqual([
      { type: "action/pressed", payload: { id: "cycle-start" } },
      { type: "action/released", payload: { id: "cycle-start" } },
    ]);
    expect(other.events()).toEqual([]);
    expect(s.toasts()).toEqual([]);
  });

  it("clears handlers and availability when the owner stops", async () => {
    s.install("app.mill", [{ id: "cycle-start", label: "Cycle start" }]);
    await eden.complete("process/launch", { appId: "app.mill" });
    const mill = await s.listen("app.mill");
    await mill.run("action/register", { id: "cycle-start" });
    await mill.run("action/set-availability", {
      id: "cycle-start",
      available: false,
      reason: "No program is loaded",
    });
    expect(await s.listed()).toEqual([
      {
        id: "app.mill/cycle-start",
        available: false,
        reason: "No program is loaded",
      },
    ]);

    s.dispatch(signal("pressed", "app.mill/cycle-start"));
    await until(() => s.toasts().length === 1);
    expect(mill.events()).toEqual([]);
    expect(s.toasts()).toEqual([
      {
        type: "warning",
        title: "Cycle start is not available",
        message: "No program is loaded",
      },
    ]);

    await eden.complete("process/stop", { appId: "app.mill" });
    expect(await s.listed()).toEqual([
      { id: "app.mill/cycle-start", available: true, reason: undefined },
    ]);
    expect(eden.runtime.services.processes.getAppInstance("app.mill")).toBe(
      undefined,
    );
    // With no handler and whenStopped "fail", the press says the app is closed.
    s.dispatch(signal("pressed", "app.mill/cycle-start"));
    await until(() => s.toasts().length === 2);
    expect(s.toasts().at(-1)).toEqual({
      type: "warning",
      title: "Cycle start did not run",
      message: "Open app.mill first.",
    });
  });

  it("launches a stopped owner and delivers after its handler registers", async () => {
    s.install("app.mill", [
      { id: "cycle-start", label: "Cycle start", whenStopped: "launch" },
    ]);
    s.dispatch(
      signal("pressed", "app.mill/cycle-start"),
      signal("released", "app.mill/cycle-start"),
    );
    const processes = eden.runtime.services.processes;
    await until(() => processes.getAppInstance("app.mill") !== undefined);
    const mill = await s.listen("app.mill");
    expect(mill.events()).toEqual([]);

    await mill.run("action/register", { id: "cycle-start" });
    await until(() => mill.events().length === 2);
    // The release came during the launch, so it follows the press.
    expect(mill.events()).toEqual([
      { type: "action/pressed", payload: { id: "cycle-start" } },
      { type: "action/released", payload: { id: "cycle-start" } },
    ]);
    expect(s.toasts()).toEqual([]);
  });

  it("delivers to a backend-only owner", async () => {
    s.install("app.bridge", [{ id: "panel.reset", label: "Reset" }], true);
    const launching = eden.complete("process/launch", { appId: "app.bridge" });
    await tick();
    const backend = eden.getBackendProcess("app.bridge");
    backend.emit("message", { type: "backend-ready" });
    await launching;

    let next = 0;
    async function run(command: string, args: unknown) {
      const commandId = `command-${next++}`;
      backend.emit("message", {
        type: "shell-command",
        command,
        commandId,
        args,
      });
      await until(() =>
        backend.messages.some(
          (message) =>
            (message as { commandId?: string }).commandId === commandId,
        ),
      );
    }
    await run("event/subscribe", { eventName: "action/pressed" });
    await run("action/register", { id: "panel.reset" });

    s.dispatch(signal("pressed", "app.bridge/panel.reset"));
    expect(backend.messages).toContainEqual({
      type: "shell-event",
      eventName: "action/pressed",
      payload: { id: "panel.reset" },
    });
  });

  it("keeps delivering while another registration of the action remains", async () => {
    s.install("app.mill", [{ id: "cycle-start", label: "Cycle start" }]);
    await eden.complete("process/launch", { appId: "app.mill" });
    const mill = await s.listen("app.mill");
    // A remounted view registers again before its old registration ends.
    await mill.run("action/register", { id: "cycle-start" });
    await mill.run("action/register", { id: "cycle-start" });
    await mill.run("action/unregister", { id: "cycle-start" });

    s.dispatch(signal("pressed", "app.mill/cycle-start"));
    expect(mill.events()).toEqual([
      { type: "action/pressed", payload: { id: "cycle-start" } },
    ]);

    await mill.run("action/unregister", { id: "cycle-start" });
    s.dispatch(signal("pressed", "app.mill/cycle-start"));
    await until(() => s.toasts().length === 1);
    expect(mill.events()).toHaveLength(1);
  });

  it("tells the user when a stopped owner cannot start", async () => {
    s.install(
      "app.bridge",
      [{ id: "panel.reset", label: "Reset", whenStopped: "launch" }],
      true,
    );
    s.dispatch(signal("pressed", "app.bridge/panel.reset"));
    await until(() => {
      try {
        return eden.getBackendProcess("app.bridge") !== undefined;
      } catch {
        return false;
      }
    });
    // The backend exits before it reports ready.
    eden.getBackendProcess("app.bridge").emit("exit", 1);
    await until(() => s.toasts().length === 1);
    expect(s.toasts()).toEqual([
      {
        type: "warning",
        title: "Reset did not run",
        message: "app.bridge could not start.",
      },
    ]);
  });

  it("opens an app with its shell action, and shows the app when it runs", async () => {
    s.install("app.mill", []);
    const open = "eden/open/app.mill";
    const views = eden.runtime.services.views;
    s.dispatch(signal("pressed", open), signal("released", open));
    await until(() => views.getViewsByAppId("app.mill").length === 1);
    const [viewId] = views.getViewsByAppId("app.mill");

    await eden.runtime.effects.run(views.hideView(viewId as number));
    expect(views.getViewInfo(viewId as number)?.visible).toBe(false);
    s.dispatch(signal("pressed", open), signal("released", open));
    await until(() => views.getViewInfo(viewId as number)?.visible === true);
    // The running app comes back. Eden does not start a second view.
    expect(views.getViewsByAppId("app.mill")).toEqual([viewId]);
    expect(s.toasts()).toEqual([]);
  });

  it("tells the user when a shell action cannot start its app", async () => {
    eden.runtime.services.installedPackages.register(
      testApp("app.mill", { backend: { entry: "backend.js" } }),
    );
    eden.runtime.services.permissions.registerApp("app.mill", []);
    s.dispatch(signal("pressed", "eden/open/app.mill"));
    await until(() => {
      try {
        return eden.getBackendProcess("app.mill") !== undefined;
      } catch {
        return false;
      }
    });
    // The app's backend exits before it reports ready.
    eden.getBackendProcess("app.mill").emit("exit", 1);
    await until(() => s.toasts().length === 1);
    expect(s.toasts()).toEqual([
      {
        type: "warning",
        title: "app.mill did not run",
        message: "app.mill could not start.",
      },
    ]);
  });
});
