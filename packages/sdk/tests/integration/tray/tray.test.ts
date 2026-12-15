import type { TrayItem } from "@edenapp/types";
import { testApp } from "../../support/apps";
import { tick } from "../../support/async";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const DISPLAY = "app.tray-display";
const svg = (name: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`;
const icon = svg;
/** Eden sends every icon to the display as a base64 SVG data URL. */
const shown = (text: string) =>
  `data:image/svg+xml;base64,${Buffer.from(text).toString("base64")}`;

interface Message {
  type: string;
  payload: unknown;
}

async function scenario() {
  const eden = await createTestEden();
  const { user } = await createTestCaller(eden, DISPLAY, ["tray/display"]);
  await eden.runtime.effects.run(
    eden.runtime.sessions.login(user.username, "password"),
  );
  const views = new Map<string, { id: number; messages: Message[] }>();

  /** Launch a frontend app and record the tray events its view receives. */
  async function launch(appId: string, permissions: string[]) {
    eden.runtime.services.installedPackages.register(testApp(appId));
    eden.runtime.services.permissions.registerApp(appId, permissions);
    await eden.complete("process/launch", { appId });
    const contents = eden.getAppView(appId).view.webContents;
    const messages: Message[] = [];
    contents.on("message-sent", (channel: string, message: Message) => {
      if (channel === "shell-message" && message.type.startsWith("tray/"))
        messages.push(message);
    });
    const view = { id: contents.id, messages };
    views.set(appId, view);
    return view;
  }

  const display = await launch(DISPLAY, ["tray/display"]);
  await eden.executeFromView(display.id, "event/subscribe", {
    eventName: "tray/changed",
  });
  const lastItems = () =>
    (display.messages.at(-1)?.payload as { items: TrayItem[] } | undefined)
      ?.items;
  return { eden, display, launch, lastItems };
}

describe("shell tray", () => {
  let s: Awaited<ReturnType<typeof scenario>>;
  let eden: TestEden;
  beforeEach(async () => {
    s = await scenario();
    eden = s.eden;
  });
  afterEach(async () => {
    await eden.dispose();
  });

  it("lists items by app and registration order and routes a tap only to the owner", async () => {
    const mail = await s.launch("app.mail", ["tray/register"]);
    const chat = await s.launch("app.chat", ["tray/register"]);
    for (const view of [mail, chat])
      await eden.executeFromView(view.id, "event/subscribe", {
        eventName: "tray/clicked",
      });

    await eden.executeFromView(mail.id, "tray/register", {
      id: "inbox",
      icon: icon("inbox"),
      label: "Inbox",
    });
    await eden.executeFromView(chat.id, "tray/register", {
      id: "rooms",
      icon: icon("rooms"),
      label: "Rooms",
      badge: 2,
    });
    await eden.executeFromView(chat.id, "tray/register", {
      id: "calls",
      icon: icon("calls"),
      label: "Calls",
    });
    // Replacing an item keeps its place in the order.
    await eden.executeFromView(chat.id, "tray/register", {
      id: "rooms",
      icon: icon("rooms-2"),
      label: "Chat rooms",
    });
    await eden.executeFromView(mail.id, "tray/update", {
      id: "inbox",
      badge: 5,
    });

    const expected = [
      {
        appId: "app.chat",
        id: "rooms",
        icon: shown(svg("rooms-2")),
        label: "Chat rooms",
        badge: 0,
        badgeTone: "info",
      },
      {
        appId: "app.chat",
        id: "calls",
        icon: shown(svg("calls")),
        label: "Calls",
        badge: 0,
        badgeTone: "info",
      },
      {
        appId: "app.mail",
        id: "inbox",
        icon: shown(svg("inbox")),
        label: "Inbox",
        badge: 5,
        badgeTone: "info",
      },
    ];
    expect(s.lastItems()).toEqual(expected);
    await expect(
      eden.executeFromView(s.display.id, "tray/list"),
    ).resolves.toEqual(expected);

    await expect(
      eden.executeFromView(s.display.id, "tray/click", {
        appId: "app.mail",
        id: "inbox",
      }),
    ).resolves.toEqual({ success: true });
    expect(mail.messages).toEqual([
      { type: "tray/clicked", payload: { id: "inbox" } },
    ]);
    expect(chat.messages).toEqual([]);
    await expect(
      eden.executeFromView(s.display.id, "tray/click", {
        appId: "app.chat",
        id: "inbox",
      }),
    ).resolves.toEqual({ success: false });
    expect(chat.messages).toEqual([]);

    await expect(
      eden.executeFromView(mail.id, "tray/update", { id: "missing" }),
    ).rejects.toThrow("Tray item missing is not registered");
    await eden.executeFromView(chat.id, "tray/remove", { id: "calls" });
    expect(s.lastItems()?.map((item) => item.id)).toEqual(["rooms", "inbox"]);
  });

  it("removes an app's items when its process stops or its backend exits", async () => {
    const mail = await s.launch("app.mail", ["tray/register"]);
    await eden.executeFromView(mail.id, "tray/register", {
      id: "inbox",
      icon: icon("inbox"),
      label: "Inbox",
    });

    const backendAppId = "app.sync";
    eden.runtime.services.installedPackages.register(
      testApp(backendAppId, {
        frontend: undefined,
        backend: { entry: "backend.js" },
      }),
    );
    eden.runtime.services.permissions.registerApp(backendAppId, [
      "tray/register",
    ]);
    const launching = eden.complete("process/launch", { appId: backendAppId });
    await tick();
    const backend = eden.getBackendProcess(backendAppId);
    backend.emit("message", { type: "backend-ready" });
    await launching;
    const command = async (commandId: string, name: string, args: object) => {
      backend.emit("message", {
        type: "shell-command",
        command: name,
        commandId,
        args,
      });
      await tick();
      return backend.messages.find(
        (message) =>
          (message as { commandId?: string } | null)?.commandId === commandId,
      );
    };
    await command("subscribe", "event/subscribe", {
      eventName: "tray/clicked",
    });
    await expect(
      command("register", "tray/register", {
        id: "status",
        icon: icon("sync"),
        label: "Sync",
      }),
    ).resolves.toMatchObject({ type: "shell-command-response" });
    expect(s.lastItems()?.map((item) => item.appId)).toEqual([
      "app.mail",
      "app.sync",
    ]);

    await eden.executeFromView(s.display.id, "tray/click", {
      appId: backendAppId,
      id: "status",
    });
    expect(backend.messages).toContainEqual({
      type: "shell-event",
      eventName: "tray/clicked",
      payload: { id: "status" },
    });
    expect(mail.messages).toEqual([]);

    backend.emit("exit", 1);
    await tick();
    expect(s.lastItems()?.map((item) => item.appId)).toEqual(["app.mail"]);

    await eden.complete("process/stop", { appId: "app.mail" });
    expect(s.lastItems()).toEqual([]);
    await expect(
      eden.executeFromView(s.display.id, "tray/list"),
    ).resolves.toEqual([]);
  });

  it("keeps items a backend registers while it starts and drops them if the start fails", async () => {
    async function startBackend(appId: string) {
      eden.runtime.services.installedPackages.register(
        testApp(appId, {
          frontend: undefined,
          backend: { entry: "backend.js" },
        }),
      );
      eden.runtime.services.permissions.registerApp(appId, ["tray/register"]);
      const launching = eden.complete("process/launch", { appId });
      launching.catch(() => undefined);
      await tick();
      const backend = eden.getBackendProcess(appId);
      // The backend registers from its top level, before it reports ready.
      backend.emit("message", {
        type: "shell-command",
        command: "tray/register",
        commandId: "register",
        args: { id: "status", icon: icon(appId), label: appId },
      });
      await tick();
      const response = backend.messages.find(
        (message) =>
          (message as { commandId?: string } | null)?.commandId === "register",
      );
      return { backend, launching, response };
    }

    const ready = await startBackend("app.ready");
    expect(ready.response).toMatchObject({
      type: "shell-command-response",
      result: { result: { success: true } },
    });
    ready.backend.emit("message", { type: "backend-ready" });
    await ready.launching;
    expect(s.lastItems()?.map((item) => item.appId)).toEqual(["app.ready"]);

    const failing = await startBackend("app.failing");
    expect(s.lastItems()?.map((item) => item.appId)).toEqual([
      "app.failing",
      "app.ready",
    ]);
    failing.backend.emit("exit", 1);
    await expect(failing.launching).rejects.toThrow();
    expect(s.lastItems()?.map((item) => item.appId)).toEqual(["app.ready"]);
  });

  it("requires the tray permissions for registration, taps, and the item list", async () => {
    const plain = await s.launch("app.plain", []);
    const owner = await s.launch("app.mail", ["tray/register"]);
    await expect(
      eden.executeFromView(plain.id, "tray/register", {
        id: "inbox",
        icon: icon("inbox"),
        label: "Inbox",
      }),
    ).rejects.toThrow("Permission denied: tray/register");
    await eden.executeFromView(owner.id, "tray/register", {
      id: "inbox",
      icon: icon("inbox"),
      label: "Inbox",
    });
    await eden.executeFromView(owner.id, "event/subscribe", {
      eventName: "tray/clicked",
    });
    await expect(
      eden.executeFromView(owner.id, "tray/click", {
        appId: "app.mail",
        id: "inbox",
      }),
    ).rejects.toThrow("Permission denied: tray/display");
    await expect(eden.executeFromView(owner.id, "tray/list")).rejects.toThrow(
      "Permission denied: tray/display",
    );
    await expect(
      eden.executeFromView(owner.id, "event/subscribe", {
        eventName: "tray/changed",
      }),
    ).rejects.toThrow("Permission denied: tray/display");
    expect(owner.messages).toEqual([]);
  });

  it("refuses items beyond the tray limit but still replaces existing ones", async () => {
    const first = await s.launch("app.first", ["tray/register"]);
    const second = await s.launch("app.second", ["tray/register"]);
    for (const index of [0, 1, 2])
      await eden.executeFromView(first.id, "tray/register", {
        id: `item-${index}`,
        icon: icon(`${index}`),
        label: `Item ${index}`,
      });
    for (const index of [3, 4, 5])
      await eden.executeFromView(second.id, "tray/register", {
        id: `item-${index}`,
        icon: icon(`${index}`),
        label: `Item ${index}`,
      });
    await expect(
      eden.executeFromView(first.id, "tray/register", {
        id: "item-6",
        icon: icon("6"),
        label: "Item 6",
      }),
    ).rejects.toThrow("The tray already shows 6 items");
    await eden.executeFromView(first.id, "tray/register", {
      id: "item-0",
      icon: icon("0"),
      label: "Renamed",
    });
    const items = await eden.executeFromView<TrayItem[]>(
      s.display.id,
      "tray/list",
    );
    expect(items.map((item) => item.label)).toEqual([
      "Renamed",
      "Item 1",
      "Item 2",
      "Item 3",
      "Item 4",
      "Item 5",
    ]);
  });

  it("sends SVG markup to the display and refuses other icons", async () => {
    const view = await s.launch("app.files", ["tray/register"]);
    const markup = `<?xml version="1.0"?>\n${svg("files")}`;

    await eden.executeFromView(view.id, "tray/register", {
      id: "files",
      icon: `  ${markup}\n`,
      label: "Files",
    });
    expect(s.lastItems()?.[0]?.icon).toBe(shown(markup));
    const tooLarge = `<svg>${"x".repeat(64 * 1024)}</svg>`;
    for (const [badIcon, message] of [
      ["assets/tray.svg", "must be SVG markup"],
      [`data:image/svg+xml,${svg("files")}`, "must be SVG markup"],
      ["<svgx/>", "must be SVG markup"],
      ["\u2709", "must be SVG markup"],
      [tooLarge, "exceeds 65536 bytes"],
    ])
      await expect(
        eden.executeFromView(view.id, "tray/update", {
          id: "files",
          icon: badIcon,
        }),
      ).rejects.toThrow(message);
    expect(s.lastItems()?.[0]?.icon).toBe(shown(markup));
  });

  it("colours a badge by its tone, keeps the tone on update, and refuses unknown tones", async () => {
    const view = await s.launch("app.alerts", ["tray/register"]);
    const tones = () => s.lastItems()?.map((item) => item.badgeTone);

    await eden.executeFromView(view.id, "tray/register", {
      id: "alerts",
      icon: icon("alerts"),
      label: "Alerts",
      badge: 1,
      badgeTone: "warning",
    });
    await eden.executeFromView(view.id, "tray/register", {
      id: "news",
      icon: icon("news"),
      label: "News",
    });
    expect(tones()).toEqual(["warning", "info"]);

    await eden.executeFromView(view.id, "tray/update", {
      id: "alerts",
      badge: 2,
    });
    expect(tones()).toEqual(["warning", "info"]);
    await eden.executeFromView(view.id, "tray/update", {
      id: "alerts",
      badgeTone: "danger",
    });
    expect(tones()).toEqual(["danger", "info"]);

    await expect(
      eden.executeFromView(view.id, "tray/update", {
        id: "alerts",
        badgeTone: "error",
      }),
    ).rejects.toThrow('but received "error"');
    await expect(
      eden.executeFromView(view.id, "tray/register", {
        id: "other",
        icon: icon("other"),
        label: "Other",
        badgeTone: "critical",
      }),
    ).rejects.toThrow('but received "critical"');
    expect(tones()).toEqual(["danger", "info"]);
  });
});
