import * as path from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import type { ElectronApplication, ElectronPage } from "./support/host";

/** Bundles the fixture, which needs Solid's compiler, into one script. */
const bundleFixture = async () => {
  const { build } = await import("vite");
  const { default: solid } = await import("vite-plugin-solid");
  const output = await build({
    configFile: false,
    logLevel: "error",
    plugins: [solid()],
    resolve: { dedupe: ["solid-js"] },
    build: {
      write: false,
      minify: false,
      lib: {
        entry: path.join(__dirname, "fixtures/page-storage.tsx"),
        name: "fixture",
        formats: ["iife"],
      },
    },
  });
  const [bundle] = Array.isArray(output) ? output : [output];
  if (!("output" in bundle)) throw new Error("Fixture was not bundled");
  return bundle.output[0].code;
};

test.describe("solid-kit page storage", () => {
  let electronApp: ElectronApplication;
  let page: ElectronPage;
  let script: string;

  test.beforeAll(async () => {
    script = await bundleFixture();
    electronApp = await electron.launch({
      executablePath: require("electron") as string,
      args: [
        ...(process.platform === "linux" ? ["--ozone-platform=x11"] : []),
        path.join(__dirname, "fixtures/blank-host.cjs"),
      ],
    });
    const opened = electronApp.waitForEvent("window");
    await electronApp.evaluate(({ BrowserWindow }) =>
      new BrowserWindow({ width: 400, height: 400 }).loadURL("about:blank"),
    );
    page = await opened;
  });
  test.afterAll(() => electronApp?.close());
  test.beforeEach(async () => {
    await page.goto("about:blank");
    await page.addScriptTag({ content: script });
  });

  type Control =
    | "setShown"
    | "setHidden"
    | "setProject"
    | "setCount"
    | "setCurrent"
    | "savedTop";
  const control = (name: Control, value?: unknown) =>
    page.evaluate(
      ([name, value]) =>
        (
          window as unknown as {
            controls: Record<string, (value: unknown) => unknown>;
          }
        ).controls[name as string](value),
      [name, value],
    );
  /** The position after the browser has laid out and reported scrolling. */
  const scrollTop = () =>
    page.locator("#list").evaluate(async (list) => {
      for (let frame = 0; frame < 2; frame += 1)
        await new Promise(requestAnimationFrame);
      return list.scrollTop;
    });
  const scrollTo = async (top: number) => {
    await page.locator("#list").evaluate((list, top) => {
      list.scrollTop = top;
    }, top);
    expect(await scrollTop()).toBe(top);
  };
  const reopen = async (
    whileClosed: () => Promise<unknown> = async () => {},
  ) => {
    await control("setShown", false);
    await whileClosed();
    await control("setShown", true);
  };

  test("restores the position per scope and has it ready at creation", async () => {
    await scrollTo(1000);
    await reopen();
    expect(await control("savedTop")).toBe(1000);
    expect(await scrollTop()).toBe(1000);

    // The list stays mounted while the scope around it changes.
    await control("setProject", "b");
    expect(await scrollTop()).toBe(0);
    await control("setProject", "a");
    expect(await scrollTop()).toBe(1000);
  });

  test("waits for rows that load later", async () => {
    await scrollTo(1000);
    await reopen(() => control("setCount", 0));
    expect(await scrollTop()).toBe(0);
    await control("setCount", 3);
    expect(await scrollTop()).toBe(0);
    await control("setCount", 100);
    expect(await scrollTop()).toBe(1000);
  });

  test("leaves the list alone once the user touched it before the rows arrived", async () => {
    await scrollTo(1000);
    await reopen(() => control("setCount", 3));
    await page.locator("#list").click();
    await control("setCount", 100);
    expect(await scrollTop()).toBe(0);
  });

  test("does not move an open list when its rows or current row change", async () => {
    await control("setCurrent", 70);
    expect(await scrollTop()).toBe(0);
    await control("setCurrent", undefined);

    await scrollTo(1000);
    await reopen(() => control("setCount", 10));
    expect(await scrollTop()).toBe(200);
    await control("setCount", 100);
    expect(await scrollTop()).toBe(200);
  });

  test("saves where the list is when it closes", async () => {
    // Emptying the list moves it to the top without a scroll to record.
    await scrollTo(1000);
    await control("setCount", 0);
    await scrollTop();
    await control("setCount", 100);
    expect(await scrollTop()).toBe(0);
    await reopen();
    expect(await scrollTop()).toBe(0);

    // Scrolling and leaving in one task reports no scroll either.
    const scrollAndLeave = (top: number, name: Control, value: unknown) =>
      page.evaluate(
        ([top, name, value]) => {
          const list = document.querySelector("#list");
          if (list) list.scrollTop = top as number;
          (
            window as unknown as {
              controls: Record<string, (value: unknown) => unknown>;
            }
          ).controls[name as string](value);
        },
        [top, name, value],
      );
    await scrollAndLeave(2000, "setShown", false);
    await control("setShown", true);
    expect(await scrollTop()).toBe(2000);
    await scrollAndLeave(1500, "setProject", "b");
    expect(await scrollTop()).toBe(0);
    await control("setProject", "a");
    expect(await scrollTop()).toBe(1500);
  });

  test("keeps the current row of each list apart", async () => {
    await control("setCurrent", 50);
    await scrollTo(400);
    await control("setCurrent", 80);
    await control("setProject", "b");
    await control("setCurrent", 50);
    await control("setProject", "a");
    expect(await scrollTop()).toBe(400);
  });

  test("keeps the saved position when the list is hidden", async () => {
    await scrollTo(1000);
    await control("setHidden", true);
    await control("setCount", 0);
    await control("setCount", 100);
    await reopen();
    await control("setHidden", false);
    expect(await scrollTop()).toBe(1000);
  });

  test("opens at the current row unless a position was saved for it", async () => {
    const centreOf = (row: number) => row * 40 + 20 - 100;

    await reopen(() => control("setCurrent", 50));
    expect(await scrollTop()).toBe(centreOf(50));

    await scrollTo(400);
    await reopen();
    expect(await scrollTop()).toBe(400);

    // Row 12 is in view at 400, so the list stays where the user left it.
    await reopen(() => control("setCurrent", 12));
    expect(await scrollTop()).toBe(400);

    await reopen(() => control("setCurrent", 80));
    expect(await control("savedTop")).toBeUndefined();
    expect(await scrollTop()).toBe(centreOf(80));
  });
});
