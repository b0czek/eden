import type {
  InputSource,
  Notification,
  ShortcutActionBindings,
} from "@edenapp/types";
import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const BRIDGE = "app.bridge";
const SOURCE = `${BRIDGE}/panel`;
const CYCLE_START = "app.mill/cycle-start";

interface Message {
  type: string;
  payload: unknown;
}

const keys = (...ids: string[]) =>
  ids.map((id) => ({ id, label: `Key ${id.toUpperCase()}` }));

async function scenario() {
  const eden = await createTestEden();
  const { user } = await createTestCaller(eden, "app.display", []);
  await eden.runtime.effects.run(
    eden.runtime.sessions.login(user.username, "password"),
  );
  /** Launch a frontend app and record the shell messages its view receives. */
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
    return { run, messages };
  }

  const display = await launch("app.display", ["notification/display"]);
  await display.run("event/subscribe", { eventName: "notification/added" });
  await display.run("notification/register-display");
  const settings = await launch("app.settings", [
    "shortcut/read",
    "shortcut/manage",
  ]);
  const bridge = await launch(BRIDGE, ["input/source"]);
  const mill = await launch("app.mill", [], {
    actions: [{ id: "cycle-start", label: "Cycle start" }],
  });
  for (const eventName of ["action/pressed", "action/released"])
    await mill.run("event/subscribe", { eventName });
  await mill.run("action/register", { id: "cycle-start" });

  /** The action events that the owner received, in order. */
  const delivered = () =>
    mill.messages
      .filter((message) => message.type.startsWith("action/"))
      .map((message) => message.type);
  const toasts = () =>
    display.messages
      .filter((message) => message.type === "notification/added")
      .map(
        (message) =>
          (message.payload as { notification: Notification }).notification,
      );
  const report = (key: string, edge: "press" | "release") =>
    bridge.run("input/report", { source: SOURCE, key, edge });
  return { eden, settings, bridge, launch, delivered, toasts, report };
}

describe("external input sources", () => {
  let s: Awaited<ReturnType<typeof scenario>>;
  let eden: TestEden;
  beforeEach(async () => {
    s = await scenario();
    eden = s.eden;
    expect(
      await s.bridge.run("input/register-source", {
        id: "panel",
        label: "Operator panel",
        keys: keys("a", "b"),
      }),
    ).toEqual({ source: SOURCE });
    await s.settings.run("shortcut/set", {
      trigger: { source: SOURCE, key: "a" },
      actionId: CYCLE_START,
    });
  });
  afterEach(async () => {
    await eden.dispose();
  });

  it("delivers a bound press and its release to the action owner", async () => {
    await s.report("a", "press");
    await s.report("a", "release");

    expect(s.delivered()).toEqual(["action/pressed", "action/released"]);
    expect(s.toasts()).toEqual([]);
  });

  it("replaces the key set on registration and releases held keys", async () => {
    await s.report("a", "press");
    await s.bridge.run("input/register-source", {
      id: "panel",
      label: "Operator panel",
      keys: keys("b", "c"),
    });

    expect(s.delivered()).toEqual(["action/pressed", "action/released"]);
    await expect(s.report("a", "press")).rejects.toThrow(
      `Source ${SOURCE} has no key a`,
    );
    await s.report("c", "press");
    const [listed] = await s.settings.run<InputSource[]>("shortcut/sources");
    expect(listed.keys.map((key) => key.id)).toEqual(["b", "c"]);
  });

  it("accepts reports only from the owner and only for registered keys", async () => {
    const other = await s.launch("app.other", ["input/source"]);
    await expect(
      other.run("input/report", { source: SOURCE, key: "a", edge: "press" }),
    ).rejects.toThrow(`The caller has no source ${SOURCE}`);
    await expect(s.report("z", "press")).rejects.toThrow(
      `Source ${SOURCE} has no key z`,
    );
    expect(s.delivered()).toEqual([]);
  });

  it("takes the source offline when its owner stops and keeps its bindings", async () => {
    await s.report("a", "press");
    await eden.complete("process/stop", { appId: BRIDGE });

    expect(s.delivered()).toEqual(["action/pressed", "action/released"]);
    expect(await s.settings.run<InputSource[]>("shortcut/sources")).toEqual([
      {
        id: SOURCE,
        appId: BRIDGE,
        label: "Operator panel",
        keys: keys("a", "b"),
        online: false,
      },
    ]);
    const entries =
      await s.settings.run<ShortcutActionBindings[]>("shortcut/list");
    expect(
      entries.find((entry) => entry.actionId === CYCLE_START)?.bindings,
    ).toEqual([
      {
        trigger: { source: SOURCE, key: "a" },
        origin: "override",
        offline: true,
      },
    ]);
  });

  it("refuses a source that no trigger could name", async () => {
    // 9 + 1 + 55 characters: one more than a trigger source can hold.
    const long = "p".repeat(55);
    await expect(
      s.bridge.run("input/register-source", {
        id: long,
        label: "Long",
        keys: keys("a"),
      }),
    ).rejects.toThrow("longer than 64 characters");
    // "app..odd" is a valid manifest ID, but not a source ID segment.
    const odd = await s.launch("app..odd", ["input/source"]);
    await expect(
      odd.run("input/register-source", {
        id: "panel",
        label: "Odd",
        keys: keys("a"),
      }),
    ).rejects.toThrow("cannot name an input source");
  });

  it("accepts an icon only as SVG path data", async () => {
    const register = (iconPath: string) =>
      s.bridge.run("input/register-source", {
        id: "panel",
        label: "Operator panel",
        keys: [{ id: "a", label: "Start", iconPath }],
      });
    await register("M4 4h16v16H4z");
    for (const iconPath of [
      '<path d="M4 4h16v16H4z"/>',
      "M4 4 url(#x)",
      `M${" 1".repeat(3000)}`,
    ])
      await expect(register(iconPath)).rejects.toThrow();
  });

  it("names an unbound key in a toast once per notice window", async () => {
    await s.report("b", "press");
    await s.report("b", "release");
    await s.report("b", "press");

    expect(s.delivered()).toEqual([]);
    expect(s.toasts()).toEqual([
      expect.objectContaining({
        type: "info",
        message: expect.stringContaining("Operator panel: Key B"),
      }),
    ]);
  });
});
