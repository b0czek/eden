import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type {
  ShortcutActionBindings,
  ShortcutSetResult,
  ShortcutTrigger,
} from "@edenapp/types";
import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import {
  type CreateTestEdenOptions,
  createTestEden,
  type TestEden,
} from "../../support/create-test-eden";

const keyboard = (key: string): ShortcutTrigger => ({
  source: "keyboard",
  key,
});

const mill = testApp("app.mill", {
  actions: [
    { id: "cycle-start", label: "Cycle start", defaultKeys: ["ctrl+r"] },
    { id: "feed-hold", label: "Feed hold", defaultKeys: ["F5"] },
  ],
});

describe("shortcut bindings", () => {
  let eden: TestEden;
  let manager: Awaited<ReturnType<typeof createTestCaller>>;
  let starts = 0;
  afterEach(async () => {
    await eden?.dispose();
  });

  async function start(options: CreateTestEdenOptions = {}) {
    eden = await createTestEden(options);
    manager = await createTestCaller(
      eden,
      "app.settings",
      ["shortcut/read", "shortcut/manage"],
      { username: `manager${++starts}` },
    );
  }
  const list = () =>
    eden.execute<ShortcutActionBindings[]>("shortcut/list", {}, manager.caller);
  const entry = async (actionId: string) =>
    (await list()).find((candidate) => candidate.actionId === actionId);
  const run = <T>(command: string, args: unknown) =>
    eden.execute<T>(`shortcut/${command}`, args, manager.caller);
  const register = (...apps: ReturnType<typeof testApp>[]) => {
    for (const app of apps)
      eden.runtime.services.installedPackages.register(app);
  };

  it("applies overrides over manifest defaults", async () => {
    await start();
    register(mill);
    const resolver = eden.runtime.services.shortcutResolver;
    resolver.registerSource("keyboard");

    expect(await entry("app.mill/cycle-start")).toEqual({
      actionId: "app.mill/cycle-start",
      broken: false,
      bindings: [{ trigger: keyboard("Ctrl+R"), origin: "default" }],
      lostDefaults: [],
    });

    await run("set", {
      trigger: keyboard("alt+h"),
      actionId: "app.mill/feed-hold",
    });
    expect(await run("clear", { trigger: keyboard("Ctrl+R") })).toEqual({
      cleared: true,
    });
    expect(await list()).toEqual([
      {
        actionId: "app.mill/cycle-start",
        broken: false,
        bindings: [],
        lostDefaults: [{ trigger: keyboard("Ctrl+R"), reason: "overridden" }],
      },
      {
        actionId: "app.mill/feed-hold",
        broken: false,
        bindings: [
          { trigger: keyboard("F5"), origin: "default" },
          { trigger: keyboard("Alt+H"), origin: "override" },
        ],
        lostDefaults: [],
      },
      {
        actionId: "eden/open/app.mill",
        broken: false,
        bindings: [],
        lostDefaults: [],
      },
    ]);
    expect(resolver.press("keyboard", "Ctrl+R")).toEqual([]);
    expect(resolver.press("keyboard", "Alt+H")).toEqual([
      {
        type: "pressed",
        actionId: "app.mill/feed-hold",
        trigger: keyboard("Alt+H"),
      },
    ]);

    expect(await run("reset", { trigger: keyboard("Ctrl+R") })).toEqual({
      reset: true,
    });
    expect((await entry("app.mill/cycle-start"))?.bindings).toEqual([
      { trigger: keyboard("Ctrl+R"), origin: "default" },
    ]);
    expect(await run("reset", { trigger: keyboard("Ctrl+R") })).toEqual({
      reset: false,
    });
  });

  it("reports a conflict unless the caller replaces the binding", async () => {
    await start();
    register(mill);
    const move = {
      trigger: keyboard("Ctrl+R"),
      actionId: "app.mill/feed-hold",
    };

    expect(await run<ShortcutSetResult>("set", move)).toEqual({
      status: "conflict",
      trigger: keyboard("Ctrl+R"),
      actionId: "app.mill/cycle-start",
    });
    expect((await entry("app.mill/feed-hold"))?.bindings).toHaveLength(1);

    expect(
      await run<ShortcutSetResult>("set", { ...move, replace: true }),
    ).toEqual({
      status: "bound",
      trigger: keyboard("Ctrl+R"),
    });
    expect(await entry("app.mill/cycle-start")).toMatchObject({
      bindings: [],
      lostDefaults: [
        {
          trigger: keyboard("Ctrl+R"),
          reason: "overridden",
          boundTo: "app.mill/feed-hold",
        },
      ],
    });
    await expect(
      run("set", { trigger: keyboard("Ctrl+Q"), actionId: "app.gone/run" }),
    ).rejects.toThrow("app.gone/run");
  });

  it("gives a shared default to the app installed first, across restarts", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "eden-shortcuts-"));
    const graphics = (appId: string) =>
      testApp(appId, {
        actions: [
          { id: "graphics", label: "Graphics", defaultKeys: ["Ctrl+G"] },
        ],
      });
    try {
      await start({ root });
      register(graphics("app.late"));
      await list();
      register(graphics("app.early"));
      expect(await entry("app.early/graphics")).toMatchObject({
        bindings: [],
        lostDefaults: [
          {
            trigger: keyboard("Ctrl+G"),
            reason: "taken",
            boundTo: "app.late/graphics",
          },
        ],
      });
      const stored = () =>
        eden.runtime.effects.run(
          eden.runtime.services.settings.get(
            "com.eden",
            "shortcuts.default-owners",
          ),
        );
      for (let attempt = 0; !(await stored()) && attempt < 50; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await eden.dispose();

      // Registration order differs after the restart; the stored owner wins.
      await start({ root });
      register(graphics("app.early"), graphics("app.late"));
      expect((await entry("app.late/graphics"))?.bindings).toEqual([
        { trigger: keyboard("Ctrl+G"), origin: "default" },
      ]);

      eden.runtime.services.installedPackages.unregister("app.late");
      expect((await entry("app.early/graphics"))?.bindings).toEqual([
        { trigger: keyboard("Ctrl+G"), origin: "default" },
      ]);
    } finally {
      await eden.dispose();
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("rejects reserved keys as defaults and overrides", async () => {
    await start({ config: { shortcuts: { reservedKeys: ["f5"] } } });
    register(mill);

    expect(await entry("app.mill/feed-hold")).toMatchObject({
      bindings: [],
      lostDefaults: [{ trigger: keyboard("F5"), reason: "reserved" }],
    });
    for (const key of [
      "F5",
      "Ctrl+C",
      "Shift+A",
      "Tab",
      "Ctrl+Shift+D",
      "Hyper+X",
    ]) {
      await expect(
        run("set", { trigger: keyboard(key), actionId: "app.mill/feed-hold" }),
      ).rejects.toThrow();
    }
  });

  it("keeps an override to an uninstalled app as a broken entry", async () => {
    await start();
    register(testApp("app.panel", { actions: [{ id: "run", label: "Run" }] }));
    const button = { source: "app.panel/buttons", key: "button-1" };
    await run("set", { trigger: button, actionId: "app.panel/run" });
    eden.runtime.services.installedPackages.unregister("app.panel");

    expect(await list()).toEqual([
      {
        actionId: "app.panel/run",
        broken: true,
        bindings: [{ trigger: button, origin: "override", offline: true }],
        lostDefaults: [],
      },
    ]);
  });

  it("pairs every press with one release to the same action", async () => {
    await start();
    register(mill);
    const resolver = eden.runtime.services.shortcutResolver;
    const signal = (type: string, actionId: string) => ({
      type,
      actionId,
      trigger: keyboard("Ctrl+R"),
    });
    // A source that is not registered resolves nothing.
    resolver.unregisterSource("keyboard");
    expect(resolver.press("keyboard", "Ctrl+R")).toEqual([]);
    resolver.registerSource("keyboard");

    expect(resolver.press("keyboard", "Ctrl+R")).toEqual([
      signal("pressed", "app.mill/cycle-start"),
    ]);
    await run("set", {
      trigger: keyboard("Ctrl+R"),
      actionId: "app.mill/feed-hold",
      replace: true,
    });
    // The release goes to the action that received the press.
    expect(resolver.release("keyboard", "ctrl+r")).toEqual([
      signal("released", "app.mill/cycle-start"),
    ]);
    expect(resolver.release("keyboard", "Ctrl+R")).toEqual([]);

    // A second press of a key that is down releases the first press.
    resolver.press("keyboard", "Ctrl+R");
    expect(resolver.press("keyboard", "Ctrl+R")).toEqual([
      signal("released", "app.mill/feed-hold"),
      signal("pressed", "app.mill/feed-hold"),
    ]);
    expect(resolver.registerSource("keyboard")).toEqual([
      signal("released", "app.mill/feed-hold"),
    ]);
    expect(resolver.release("keyboard", "Ctrl+R")).toEqual([]);

    resolver.press("keyboard", "Ctrl+R");
    expect(resolver.unregisterSource("keyboard")).toEqual([
      signal("released", "app.mill/feed-hold"),
    ]);
    expect(resolver.press("keyboard", "Ctrl+R")).toEqual([]);
  });

  it("requires shortcut/read to list and shortcut/manage to edit", async () => {
    await start();
    register(mill);
    const other = await createTestCaller(eden, "app.other", [], {
      username: "other",
    });
    const reader = await createTestCaller(
      eden,
      "app.reader",
      ["shortcut/read"],
      {
        username: "reader",
      },
    );
    await expect(
      eden.execute("shortcut/list", {}, other.caller),
    ).rejects.toThrow("shortcut/read");
    await expect(
      eden.execute("shortcut/list", {}, reader.caller),
    ).resolves.toHaveLength(3);
    for (const [command, args] of [
      ["set", { trigger: keyboard("Alt+H"), actionId: "app.mill/feed-hold" }],
      ["clear", { trigger: keyboard("Ctrl+R") }],
      ["reset", { trigger: keyboard("Ctrl+R") }],
    ] as const) {
      await expect(
        eden.execute(`shortcut/${command}`, args, reader.caller),
      ).rejects.toThrow("shortcut/manage");
    }
  });
});
