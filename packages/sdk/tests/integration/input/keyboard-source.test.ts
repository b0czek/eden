import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

interface Message {
  type: string;
  payload: unknown;
}

const ctrl = { ctrl: true };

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

  const settings = await launch("app.settings", [
    "shortcut/read",
    "shortcut/manage",
  ]);
  const mill = await launch("app.mill", [], {
    actions: [{ id: "cycle-start", label: "Cycle start" }],
  });
  for (const eventName of ["action/pressed", "action/released"])
    await mill.run("event/subscribe", { eventName });
  await mill.run("action/register", { id: "cycle-start" });
  await settings.run("shortcut/set", {
    trigger: { source: "keyboard", key: "ctrl+r" },
    actionId: "app.mill/cycle-start",
  });

  const actionEvents = () =>
    mill.messages
      .filter((message) => message.type.startsWith("action/"))
      .map((message) => message.type);
  return { eden, keyboard: eden.platform.keyboardInput, actionEvents };
}

describe("keyboard source", () => {
  let eden: TestEden;
  let s: Awaited<ReturnType<typeof scenario>>;
  beforeEach(async () => {
    s = await scenario();
    eden = s.eden;
  });
  afterEach(async () => {
    await eden.dispose();
  });

  it("runs a bound key and keeps only bound keys from the app", async () => {
    expect(s.keyboard.key("down", "KeyR", ctrl)).toBe(true);
    // Auto-repeat of a held key does not press again.
    expect(s.keyboard.key("down", "KeyR", { ...ctrl, repeat: true })).toBe(
      true,
    );
    // The user lets go of Ctrl first. The release still goes to Ctrl+R.
    expect(s.keyboard.key("up", "KeyR")).toBe(true);
    expect(s.actionEvents()).toEqual(["action/pressed", "action/released"]);

    // Unbound and reserved keys go to the focused app.
    for (const [code, input] of [
      ["KeyT", ctrl],
      ["KeyC", ctrl],
      ["KeyR", {}],
      ["ControlLeft", ctrl],
    ] as const) {
      expect(s.keyboard.key("down", code, input)).toBe(false);
      expect(s.keyboard.key("up", code, input)).toBe(false);
    }
    expect(s.actionEvents()).toHaveLength(2);
  });

  it("releases a held key when Eden loses keyboard focus", async () => {
    expect(s.keyboard.key("down", "KeyR", ctrl)).toBe(true);
    s.keyboard.focusLost();
    expect(s.actionEvents()).toEqual(["action/pressed", "action/released"]);
    // The key-up after the focus change belongs to the app.
    expect(s.keyboard.key("up", "KeyR", ctrl)).toBe(false);
    expect(s.actionEvents()).toHaveLength(2);
  });

  it("passes bound keys to the page while no user is signed in", async () => {
    await eden.runtime.effects.run(eden.runtime.sessions.logout());
    expect(s.keyboard.key("down", "KeyR", ctrl)).toBe(false);
    expect(s.keyboard.key("up", "KeyR", ctrl)).toBe(false);
  });
});
