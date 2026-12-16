import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

interface Message {
  type: string;
  payload: unknown;
}

const ctrl = { ctrl: true };
const PANEL = "app.bridge/panel";

async function scenario() {
  const eden = await createTestEden();
  const { user } = await createTestCaller(eden, "app.display", []);
  await eden.runtime.effects.run(
    eden.runtime.sessions.login(user.username, "password"),
  );
  async function launch(
    appId: string,
    permissions: string[],
    manifest: Parameters<typeof testApp>[1] = {},
  ) {
    eden.runtime.services.installedPackages.register(testApp(appId, manifest));
    eden.runtime.services.permissions.registerApp(appId, permissions);
    await eden.complete("process/launch", { appId });
    const contents = eden.getAppView(appId).view.webContents;
    const messages: Message[] = [];
    contents.on("message-sent", (channel: string, message: Message) => {
      if (channel === "shell-message") messages.push(message);
    });
    const run = <T>(command: string, args?: unknown) =>
      eden.executeFromView<T>(contents.id, command, args);
    return { run, messages, contents };
  }

  const settings = await launch("app.settings", [
    "shortcut/read",
    "shortcut/manage",
  ]);
  await settings.run("event/subscribe", { eventName: "shortcut/captured" });
  const bridge = await launch("app.bridge", ["input/source"]);
  await bridge.run("input/register-source", {
    id: "panel",
    label: "Operator panel",
    keys: [{ id: "start", label: "Start" }],
  });
  const mill = await launch("app.mill", [], {
    actions: [{ id: "cycle-start", label: "Cycle start" }],
  });
  for (const eventName of ["action/pressed", "action/released"])
    await mill.run("event/subscribe", { eventName });
  await mill.run("action/register", { id: "cycle-start" });
  for (const trigger of [
    { source: "keyboard", key: "Ctrl+R" },
    { source: PANEL, key: "start" },
  ])
    await settings.run("shortcut/set", {
      trigger,
      actionId: "app.mill/cycle-start",
    });

  return {
    eden,
    settings,
    keyboard: eden.platform.keyboardInput,
    report: (edge: "press" | "release") =>
      bridge.run("input/report", { source: PANEL, key: "start", edge }),
    captured: () =>
      settings.messages
        .filter((message) => message.type === "shortcut/captured")
        .map((message) => message.payload),
    delivered: () =>
      mill.messages.filter((message) => message.type === "action/pressed")
        .length,
    released: () =>
      mill.messages.filter((message) => message.type === "action/released")
        .length,
  };
}

describe("shortcut capture", () => {
  let eden: TestEden;
  let s: Awaited<ReturnType<typeof scenario>>;
  beforeEach(async () => {
    s = await scenario();
    eden = s.eden;
  });
  afterEach(async () => {
    await eden.dispose();
  });

  it("gives the next keyboard press to the capture instead of its action", async () => {
    await s.settings.run("shortcut/capture");
    // A reserved key is not a trigger, so it still reaches the app.
    expect(s.keyboard.key("down", "Escape")).toBe(false);
    expect(s.keyboard.key("down", "KeyR", ctrl)).toBe(true);
    expect(s.keyboard.key("up", "KeyR", ctrl)).toBe(true);
    expect(s.captured()).toEqual([
      {
        captureId: expect.any(String),
        trigger: { source: "keyboard", key: "Ctrl+R" },
      },
    ]);
    expect(s.delivered()).toBe(0);

    // One capture takes one press.
    expect(s.keyboard.key("down", "KeyR", ctrl)).toBe(true);
    expect(s.delivered()).toBe(1);
  });

  it("captures a press from an external source", async () => {
    await s.settings.run("shortcut/capture");
    await s.report("press");
    await s.report("release");
    expect(s.captured()).toEqual([
      {
        captureId: expect.any(String),
        trigger: { source: PANEL, key: "start" },
      },
    ]);
    expect(s.delivered()).toBe(0);
  });

  it("runs actions again after the capture is cancelled", async () => {
    await s.settings.run("shortcut/capture");
    expect(await s.settings.run("shortcut/cancel-capture")).toEqual({
      cancelled: true,
    });
    await s.report("press");
    expect(s.captured()).toEqual([]);
    expect(s.delivered()).toBe(1);
  });

  it("ends the capture when the capturing app stops", async () => {
    await s.settings.run("shortcut/capture");
    await eden.complete("process/stop", { appId: "app.settings" });
    await s.report("press");
    expect(s.delivered()).toBe(1);
  });

  it("ends the capture when its view loses focus, so presses run their actions", async () => {
    const { captureId } = await s.settings.run<{ captureId: string }>(
      "shortcut/capture",
    );
    (s.settings.contents as unknown as { emit(event: string): void }).emit(
      "blur",
    );
    expect(s.captured()).toEqual([
      { captureId, cancelled: true, reason: "focus-lost" },
    ]);
    await s.report("press");
    expect(s.delivered()).toBe(1);
  });

  it("does not take a press while its view is hidden", async () => {
    const { captureId } = await s.settings.run<{ captureId: string }>(
      "shortcut/capture",
    );
    const views = eden.runtime.services.views;
    const [viewId] = views.getViewsByAppId("app.settings");
    await eden.runtime.effects.run(views.hideView(viewId as number));
    await s.report("press");
    expect(s.captured()).toEqual([
      { captureId, cancelled: true, reason: "hidden" },
    ]);
    expect(s.delivered()).toBe(1);
  });

  it("tells a replaced capture that it ended", async () => {
    const first = await s.settings.run<{ captureId: string }>(
      "shortcut/capture",
    );
    const second = await s.settings.run<{ captureId: string }>(
      "shortcut/capture",
    );
    expect(second.captureId).not.toBe(first.captureId);
    expect(s.captured()).toEqual([
      { captureId: first.captureId, cancelled: true, reason: "replaced" },
    ]);
  });

  it("releases a held key before a capture takes its next press", async () => {
    expect(s.keyboard.key("down", "KeyR", ctrl)).toBe(true);
    await s.settings.run("shortcut/capture");
    // The key is down again with no key-up in between.
    expect(s.keyboard.key("down", "KeyR", ctrl)).toBe(true);
    expect(s.delivered()).toBe(1);
    expect(s.released()).toBe(1);
  });
});
