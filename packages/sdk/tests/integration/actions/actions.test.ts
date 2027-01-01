import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { ActionInfo, RuntimeAppManifest } from "@edenapp/types";
import { DEFAULT_PACKAGE_ICON_DATA_URL } from "../../../src/applications/packages/default-icon";
import { log } from "../../../src/platform/logging/logger";
import { testApp } from "../../support/apps";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

const svg = (name: string) => `<svg><title>${name}</title></svg>`;
const dataUrl = (markup: string) =>
  `data:image/svg+xml;base64,${Buffer.from(markup).toString("base64")}`;

describe("action list", () => {
  let eden: TestEden;
  afterEach(async () => {
    await eden?.dispose();
  });

  async function install(
    app: RuntimeAppManifest,
    files: Record<string, string> = {},
  ) {
    const directory = path.join(eden.paths.appsDirectory, app.id);
    await fs.mkdir(directory, { recursive: true });
    for (const [file, content] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(directory, file)), {
        recursive: true,
      });
      await fs.writeFile(path.join(directory, file), content);
    }
    eden.runtime.services.installedPackages.register(app);
  }

  it("lists every installed app's manifest actions with their owner", async () => {
    eden = await createTestEden();
    await install(
      testApp("app.mill", {
        name: { en: "Mill", pl: "Frezarka" },
        icon: "icon.svg",
        actions: [
          {
            id: "cycle-start",
            label: { en: "Cycle start", pl: "Start cyklu" },
            description: "Start the loaded program",
            icon: "icons/start.svg",
            defaultKeys: ["Ctrl+R"],
            whenStopped: "fail",
          },
          { id: "feed-hold", label: "Feed hold", icon: "../outside.svg" },
        ],
      }),
      { "icon.svg": svg("mill"), "icons/start.svg": svg("start") },
    );
    // A backend-only app owns actions too; it has no icon of its own.
    await install(
      testApp("app.bridge", {
        frontend: undefined,
        backend: { entry: "backend.js" },
        actions: [{ id: "panel.reset", label: "Reset panel" }],
      }),
    );
    await install(testApp("app.plain"));
    // The launcher does not list a hidden app, so the shell cannot open it.
    await install(testApp("app.hidden", { hidden: true }));

    const viewer = await createTestCaller(eden, "app.settings", [
      "action/read",
    ]);
    const warnings = jest
      .spyOn(log, "warn")
      .mockImplementation(() => undefined);
    let actions: ActionInfo[];
    try {
      actions = await eden.execute<ActionInfo[]>(
        "action/list",
        {},
        viewer.caller,
      );
    } finally {
      warnings.mockRestore();
    }

    const mill = {
      appId: "app.mill",
      name: { en: "Mill", pl: "Frezarka" },
      icon: dataUrl(svg("mill")),
    };
    const shell = { appId: "eden", name: "Eden" };
    expect(actions).toEqual([
      {
        id: "app.bridge/panel.reset",
        owner: {
          appId: "app.bridge",
          name: "app.bridge",
          icon: DEFAULT_PACKAGE_ICON_DATA_URL,
        },
        label: "Reset panel",
        available: true,
      },
      {
        id: "app.mill/cycle-start",
        owner: mill,
        label: { en: "Cycle start", pl: "Start cyklu" },
        description: "Start the loaded program",
        icon: dataUrl(svg("start")),
        available: true,
      },
      // An icon outside the package does not resolve, as with app icons.
      {
        id: "app.mill/feed-hold",
        owner: mill,
        label: "Feed hold",
        available: true,
      },
      // The shell opens each launcher app, under the app's name and icon.
      {
        id: "eden/open/app.mill",
        owner: shell,
        label: { en: "Mill", pl: "Frezarka" },
        icon: dataUrl(svg("mill")),
        available: true,
      },
      {
        id: "eden/open/app.plain",
        owner: shell,
        label: "app.plain",
        icon: DEFAULT_PACKAGE_ICON_DATA_URL,
        available: true,
      },
    ]);
  });

  it("requires the action/read permission", async () => {
    eden = await createTestEden();
    const other = await createTestCaller(eden, "app.other", []);
    await expect(eden.execute("action/list", {}, other.caller)).rejects.toThrow(
      "action/read",
    );
  });
});
