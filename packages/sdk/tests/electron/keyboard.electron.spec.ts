import { expect, test } from "@playwright/test";
import { APP_ID } from "./support/fixtures";
import { useElectronHost } from "./support/host";

test.describe
  .serial("keyboard through Electron", () => {
    const getHost = useElectronHost({
      fixtures: ["integration"],
      launchFixture: true,
    });
    test("supports keyboard focus, policy, and input across nested shadow DOM", async () => {
      const host = getHost();

      const focused = await host.electronApp?.evaluate(
        ({ webContents }, appId) => {
          const contents = webContents
            .getAllWebContents()
            .find((candidate) => candidate.getURL().includes(appId));
          if (!contents) throw new Error("Integration app view not found");

          contents.focus();
          return contents.executeJavaScript(`(() => {
            const input = document
              .getElementById("shadow-input-host")
              .shadowRoot
              .getElementById("inner-shadow-input-host")
              .shadowRoot
              .getElementById("shadow-input");
            input.focus();
            return input === input.getRootNode().activeElement;
          })()`);
        },
        APP_ID,
      );
      expect(focused).toBe(true);

      await expect
        .poll(async () => {
          return host.electronApp?.evaluate(({ webContents }, appId) => {
            const contents = webContents
              .getAllWebContents()
              .find((candidate) => candidate.getURL().includes(appId));
            if (!contents) return false;

            return contents.executeJavaScript(`window.edenKeyboard
              .getState()
              .then(({ visible, placementMode, target }) => ({
                visible,
                placementMode,
                targetKind: target?.kind,
              }))`);
          }, APP_ID);
        })
        .toEqual({
          visible: true,
          placementMode: "floating",
          targetKind: "input",
        });

      const actionResult = await host.electronApp?.evaluate(
        ({ webContents }) => {
          const contents = webContents
            .getAllWebContents()
            .find((candidate) =>
              candidate.getURL().includes("keyboard-ui/index.html"),
            );
          if (!contents) throw new Error("Keyboard view not found");

          return contents.executeJavaScript(
            'window.edenKeyboard.sendAction({ type: "insertText", text: "Eden" })',
          );
        },
      );
      expect(actionResult).toEqual({ success: true });

      await expect
        .poll(async () => {
          return host.electronApp?.evaluate(({ webContents }, appId) => {
            const contents = webContents
              .getAllWebContents()
              .find((candidate) => candidate.getURL().includes(appId));
            if (!contents) return undefined;

            return contents.executeJavaScript(
              "document.body.dataset.shadowInputValue",
            );
          }, APP_ID);
        })
        .toBe("Eden");

      const page = host.electronApp
        ?.context()
        .pages()
        .find((candidate) => candidate.url().includes(APP_ID));
      const keyboard = host.electronApp
        ?.context()
        .pages()
        .find((candidate) =>
          candidate.url().includes("keyboard-ui/index.html"),
        );
      if (!page || !keyboard)
        throw new Error("Keyboard or target view unavailable");
      const input = page.locator("#shadow-input");
      await expect(input).toBeFocused();
      expect(await page.evaluate(() => document.hasFocus())).toBe(true);
      if (process.platform === "linux") {
        expect(
          await host.electronApp?.evaluate(({ app }) =>
            app.commandLine.getSwitchValue("ozone-platform"),
          ),
        ).toBe("x11");
      }
      await input.evaluate((element: HTMLInputElement) => {
        element.value = "Updated";
        element.dispatchEvent(
          new InputEvent("input", { bubbles: true, composed: true }),
        );
      });
      await keyboard.locator('[data-skbtn="q"]').click();
      await expect(input).toHaveValue("Updatedq");
      await expect(input).toBeFocused();
      expect(await page.evaluate(() => document.hasFocus())).toBe(true);
    });

    test("edits number inputs and hides the on-screen keyboard", async () => {
      const host = getHost();

      const focused = await host.electronApp?.evaluate(
        ({ webContents }, appId) => {
          const contents = webContents
            .getAllWebContents()
            .find((candidate) => candidate.getURL().includes(appId));
          if (!contents) throw new Error("Integration app view not found");

          contents.focus();
          return contents.executeJavaScript(`(() => {
          const input = document.getElementById("number-input");
          input.focus();
          return input === document.activeElement;
        })()`);
        },
        APP_ID,
      );
      expect(focused).toBe(true);

      await expect
        .poll(async () => {
          return host.electronApp?.evaluate(({ webContents }, appId) => {
            const contents = webContents
              .getAllWebContents()
              .find((candidate) => candidate.getURL().includes(appId));
            if (!contents) return undefined;

            return contents.executeJavaScript(`window.edenKeyboard
              .getState()
              .then(({ visible, target }) => ({
                visible,
                inputType: target?.inputType,
              }))`);
          }, APP_ID);
        })
        .toEqual({ visible: true, inputType: "number" });

      const actionResults = await host.electronApp?.evaluate(
        ({ webContents }) => {
          const contents = webContents
            .getAllWebContents()
            .find((candidate) =>
              candidate.getURL().includes("keyboard-ui/index.html"),
            );
          if (!contents) throw new Error("Keyboard view not found");

          return contents.executeJavaScript(`(async () => [
          await window.edenKeyboard.sendAction({ type: "insertText", text: "4" }),
          await window.edenKeyboard.sendAction({ type: "insertText", text: "2" }),
          await window.edenKeyboard.sendAction({ type: "backspace" }),
        ])()`);
        },
      );
      expect(actionResults).toEqual([
        { success: true },
        { success: true },
        { success: true },
      ]);

      await expect
        .poll(async () => {
          return host.electronApp?.evaluate(({ webContents }, appId) => {
            const contents = webContents
              .getAllWebContents()
              .find((candidate) => candidate.getURL().includes(appId));
            if (!contents) return undefined;

            return contents.executeJavaScript(
              "document.body.dataset.numberInputValue",
            );
          }, APP_ID);
        })
        .toBe("4");

      const hideResult = await host.electronApp?.evaluate(({ webContents }) => {
        const contents = webContents
          .getAllWebContents()
          .find((candidate) =>
            candidate.getURL().includes("keyboard-ui/index.html"),
          );
        if (!contents) throw new Error("Keyboard view not found");

        return contents.executeJavaScript("window.edenKeyboard.hide()");
      });
      expect(hideResult).toEqual({ success: true });

      await expect
        .poll(async () => {
          return host.electronApp?.evaluate(({ webContents }, appId) => {
            const contents = webContents
              .getAllWebContents()
              .find((candidate) => candidate.getURL().includes(appId));
            if (!contents) return undefined;

            return contents.executeJavaScript(
              "window.edenKeyboard.getState().then((state) => state.visible)",
            );
          }, APP_ID);
        })
        .toBe(false);
    });

    test("selects a number field's value on focus, so the first key replaces it", async () => {
      const host = getHost();
      const pages = host.electronApp?.context().pages() ?? [];
      const page = pages.find((candidate) => candidate.url().includes(APP_ID));
      const keyboard = pages.find((candidate) =>
        candidate.url().includes("keyboard-ui/index.html"),
      );
      if (!page || !keyboard)
        throw new Error("Keyboard or target view unavailable");
      const key = (name: string) =>
        keyboard.locator(`[data-skbtn="${name}"]`).click();

      const decimal = page.locator("#decimal-input");
      await decimal.click();
      await expect(keyboard.locator('[data-skbtn="7"]')).toBeVisible();
      await key("7");
      await key("5");
      await expect(decimal).toHaveValue("75");

      // A tap in the field places the caret: keys no longer replace.
      await decimal.click();
      await key("1");
      await expect(decimal).toHaveValue(/^(175|715|751)$/);
    });

    test("fires change when the user leaves a field the on-screen keyboard edited", async () => {
      const host = getHost();
      const pages = host.electronApp?.context().pages() ?? [];
      const page = pages.find((candidate) => candidate.url().includes(APP_ID));
      const keyboard = pages.find((candidate) =>
        candidate.url().includes("keyboard-ui/index.html"),
      );
      if (!page || !keyboard)
        throw new Error("Keyboard or target view unavailable");
      const key = (name: string) =>
        keyboard.locator(`[data-skbtn="${name}"]`).click();
      const input = page.locator("#change-input");
      const changeEvents = () =>
        page.evaluate(
          () => (window as unknown as { changeEvents: string[] }).changeEvents,
        );
      const focusAtEnd = async () => {
        await input.evaluate((element: HTMLInputElement) => {
          element.value = "start";
          (window as unknown as { changeEvents: string[] }).changeEvents = [];
          element.focus();
          element.setSelectionRange(5, 5);
        });
        await expect(keyboard.locator('[data-skbtn="x"]')).toBeVisible();
      };
      const leave = () =>
        input.evaluate((element: HTMLInputElement) => element.blur());

      await focusAtEnd();
      await key("x");
      await key("y");
      await expect(input).toHaveValue("startxy");
      expect(await changeEvents()).toEqual([]);
      await leave();
      expect(await changeEvents()).toEqual(["startxy"]);

      await focusAtEnd();
      await key("x");
      await key("{bksp}");
      await expect(input).toHaveValue("start");
      await leave();
      expect(await changeEvents()).toEqual([]);

      await focusAtEnd();
      await key("q");
      await key("{enter}");
      expect(await changeEvents()).toEqual(["startq"]);
      await leave();
      expect(await changeEvents()).toEqual(["startq"]);

      // Physical typing makes the browser fire its own change on leave.
      await focusAtEnd();
      await key("a");
      await page.keyboard.type("b");
      await expect(input).toHaveValue("startab");
      await leave();
      expect(await changeEvents()).toEqual(["startab"]);
    });

    test("types accented letters when a finger holds a letter", async () => {
      const host = getHost();
      const context = host.electronApp?.context();
      const pages = context?.pages() ?? [];
      const page = pages.find((candidate) => candidate.url().includes(APP_ID));
      const keyboard = pages.find((candidate) =>
        candidate.url().includes("keyboard-ui/index.html"),
      );
      if (!context || !page || !keyboard)
        throw new Error("Keyboard or target view unavailable");
      const touch = await context.newCDPSession(keyboard);
      const forms = keyboard.locator(".keyboard-variants");
      const press = async (
        name: string,
        { hold = false, slideKeys = 0 } = {},
      ) => {
        const box = await keyboard
          .locator(`[data-skbtn="${name}"]`)
          .boundingBox();
        if (!box) throw new Error(`Key ${name} is not visible`);
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        if (hold) {
          await expect(forms).toBeVisible();
          const row = await forms.boundingBox();
          const pageWidth = await keyboard.evaluate(() => window.innerWidth);
          if (!row) throw new Error(`The forms of ${name} are not visible`);
          expect(row.x).toBeGreaterThanOrEqual(0);
          expect(row.x + row.width).toBeLessThanOrEqual(pageWidth);
        }
        // A finger moves in small steps; the browser must not take it as a pan.
        for (let step = 1; step <= 8 && slideKeys; step += 1)
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: x + (box.width * slideKeys * step) / 8, y }],
          });
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await expect(forms).toHaveCount(0);
      };
      const input = page.locator("#change-input");
      await input.evaluate((element: HTMLInputElement) => {
        element.value = "";
        element.focus();
      });
      await expect(keyboard.locator('[data-skbtn="z"]')).toBeVisible();

      await press("z");
      await expect(input).toHaveValue("z");
      await press("z", { hold: true });
      await expect(input).toHaveValue("zż");
      await press("z", { hold: true, slideKeys: 1 });
      await expect(input).toHaveValue("zżź");
      await press("{shift}");
      await press("L", { hold: true });
      await expect(input).toHaveValue("zżźŁ");
      // Near the right edge the forms go to the left.
      await press("o", { hold: true, slideKeys: -1 });
      await expect(input).toHaveValue("zżźŁö");
      // Sliding off the forms keeps the letter that the press typed.
      await press("o", { hold: true, slideKeys: 1 });
      await expect(input).toHaveValue("zżźŁöo");
      await press("a", { hold: true, slideKeys: 8 });
      await expect(input).toHaveValue("zżźŁöoă");
      await press("{shift}");
      await press("S", { hold: true, slideKeys: 2 });
      await expect(input).toHaveValue("zżźŁöoăẞ");
    });
  });

test.describe("keyboard with an interface scale set at startup", () => {
  const getHost = useElectronHost({
    fixtures: ["integration"],
    launchFixture: true,
    settings: { "com.eden": { "general.interfaceScale": "1.5" } },
  });

  test("fills its window with keys drawn at that scale", async () => {
    const host = getHost();
    const focused = await host.electronApp?.evaluate(
      ({ webContents }, appId) => {
        const contents = webContents
          .getAllWebContents()
          .find((candidate) => candidate.getURL().includes(appId));
        if (!contents) throw new Error("Integration app view not found");
        contents.focus();
        return contents.executeJavaScript(`(() => {
          const input = document.getElementById("number-input");
          input.focus();
          return input === document.activeElement;
        })()`);
      },
      APP_ID,
    );
    expect(focused).toBe(true);

    const keyboard = await expect
      .poll(() =>
        host.electronApp
          ?.context()
          .pages()
          .some((page) => page.url().includes("keyboard-ui/index.html")),
      )
      .toBe(true)
      .then(() =>
        host.electronApp
          ?.context()
          .pages()
          .find((page) => page.url().includes("keyboard-ui/index.html")),
      );
    if (!keyboard) throw new Error("Keyboard view unavailable");

    // The window is sized for the scaled rows; at 1.5 the rows must reach
    // its bottom instead of ending a third of the way up.
    await expect
      .poll(() =>
        keyboard.evaluate(() => {
          const rows = document.querySelectorAll(".hg-row");
          const last = rows[rows.length - 1];
          if (!last) return Number.POSITIVE_INFINITY;
          return window.innerHeight - last.getBoundingClientRect().bottom;
        }),
      )
      .toBeLessThan(32);
  });
});

for (const shutdown of ["close foundation", "quit host"] as const) {
  test.describe(`keyboard shutdown: ${shutdown}`, () => {
    const getHost = useElectronHost();

    test("releases native listeners without accessing a destroyed window", async () => {
      const host = getHost();
      const app = host.electronApp;
      if (!app) throw new Error("Electron app is not running");
      const errors: string[] = [];
      app.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      expect(
        await app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().some(
            (window) => window.getParentWindow() !== null,
          ),
        ),
      ).toBe(true);

      if (shutdown === "close foundation") {
        const exited = new Promise<void>((resolve) =>
          app.once("close", () => resolve()),
        );
        await app.evaluate(({ BrowserWindow }) => {
          const foundation = BrowserWindow.getAllWindows().find(
            (window) => window.getTitle() === "Eden Electron Integration",
          );
          if (!foundation) throw new Error("Foundation window is unavailable");
          foundation.close();
        });
        await exited;
      } else {
        await app.close();
      }
      host.electronApp = undefined;
      expect(errors).toEqual([]);
    });
  });
}
