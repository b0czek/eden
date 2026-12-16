import { expect, test } from "@playwright/test";
import { APP_ID } from "./support/fixtures";
import { useElectronHost } from "./support/host";

type IntegrationGlobal = typeof globalThis & {
  __edenIntegration: {
    execute(command: string, args: unknown): Promise<unknown>;
  };
};

test.describe
  .serial("keyboard shortcuts through Electron", () => {
    const getHost = useElectronHost({
      fixtures: ["integration"],
      launchFixture: true,
    });

    test("keeps a bound key from the page and passes other keys", async () => {
      const host = getHost();
      await host.electronApp?.evaluate(
        (_electron, appId) =>
          (globalThis as IntegrationGlobal).__edenIntegration.execute(
            "shortcut/set",
            {
              trigger: { source: "keyboard", key: "Ctrl+F9" },
              actionId: `eden/open/${appId}`,
            },
          ),
        APP_ID,
      );
      const page = host.electronApp
        ?.context()
        .pages()
        .find((candidate) => candidate.url().includes(APP_ID));
      if (!page) throw new Error("Integration app view not found");
      await page.evaluate(() => {
        const seen: string[] = [];
        (window as typeof window & { seenKeys?: string[] }).seenKeys = seen;
        for (const type of ["keydown", "keyup"])
          document.addEventListener(
            type,
            (event) => seen.push(`${type} ${(event as KeyboardEvent).code}`),
            true,
          );
      });

      // Native input events pass before-input-event, as a real keyboard does.
      await host.electronApp?.evaluate(({ webContents }, appId) => {
        const contents = webContents
          .getAllWebContents()
          .find((candidate) => candidate.getURL().includes(appId));
        if (!contents) throw new Error("Integration app view not found");
        contents.focus();
        for (const keyCode of ["F9", "F8"])
          for (const type of ["keyDown", "keyUp"] as const)
            contents.sendInputEvent({ type, keyCode, modifiers: ["control"] });
      }, APP_ID);

      await expect
        .poll(() =>
          page.evaluate(() =>
            (
              (window as typeof window & { seenKeys?: string[] }).seenKeys ?? []
            ).filter((key) => key.endsWith(" F8") || key.endsWith(" F9")),
          ),
        )
        .toEqual(["keydown F8", "keyup F8"]);
    });
  });

type ResolverGlobal = typeof globalThis & {
  __edenIntegration: {
    runtime: {
      services: {
        shortcutResolver: { press(source: string, key: string): unknown };
      };
    };
  };
};

test.describe
  .serial("held shortcut keys through Electron", () => {
    const getHost = useElectronHost({
      fixtures: ["integration"],
      launchFixture: true,
    });

    test("releases a held key when the view that took it closes", async () => {
      const host = getHost();
      await host.electronApp?.evaluate(
        (_electron, appId) =>
          (globalThis as IntegrationGlobal).__edenIntegration.execute(
            "shortcut/set",
            {
              trigger: { source: "keyboard", key: "Ctrl+F9" },
              actionId: `eden/open/${appId}`,
            },
          ),
        APP_ID,
      );
      await host.electronApp?.evaluate(({ webContents }, appId) => {
        const contents = webContents
          .getAllWebContents()
          .find((candidate) => candidate.getURL().includes(appId));
        if (!contents) throw new Error("Integration app view not found");
        contents.focus();
        contents.sendInputEvent({
          type: "keyDown",
          keyCode: "F9",
          modifiers: ["control"],
        });
      }, APP_ID);
      await host.electronApp?.evaluate(
        (_electron, appId) =>
          (globalThis as IntegrationGlobal).__edenIntegration.execute(
            "process/stop",
            { appId },
          ),
        APP_ID,
      );

      // A key that is still held is released before its next press.
      await expect
        .poll(() =>
          host.electronApp?.evaluate(() =>
            (
              globalThis as ResolverGlobal
            ).__edenIntegration.runtime.services.shortcutResolver.press(
              "keyboard",
              "Ctrl+F9",
            ),
          ),
        )
        .toEqual([
          {
            type: "pressed",
            actionId: "eden/open/com.eden.integration.fixture",
            trigger: { source: "keyboard", key: "Ctrl+F9" },
          },
        ]);
    });
  });
