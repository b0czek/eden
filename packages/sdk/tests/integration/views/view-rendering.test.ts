import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import * as Effect from "effect/Effect";
import { createFloatingWindows } from "../../../src/desktop/views/floating-windows";
import { createViewRendering } from "../../../src/desktop/views/rendering";
import { createTiling } from "../../../src/desktop/views/tiling";
import { directAppFrontends } from "../../support/app-frontends";
import { testApp } from "../../support/apps";
import { gate } from "../../support/async";
import { createEffectRuntime } from "../../support/effect-runtime";
import { InMemoryPlatform } from "../../support/in-memory-platform";

it.each([false, true])(
  "renders later views while earlier CSS is pending (closed=%s)",
  async (closed) => {
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "eden-view-rendering-"),
    );
    const effects = createEffectRuntime();
    const inserting = gate();
    const finishCss = gate();
    const rendered = gate<string>();
    try {
      await fs.mkdir(path.join(directory, "edencss"));
      await fs.mkdir(path.join(directory, "app-frame"));
      await fs.writeFile(
        path.join(directory, "edencss/eden.css"),
        "body { color: red; }",
      );
      await fs.writeFile(
        path.join(directory, "app-frame/frame.css"),
        ".frame { display: flex; }",
      );
      await fs.writeFile(
        path.join(directory, "app-frame/frame-injector.js"),
        "window.frameReady = true;",
      );
      const platform = new InMemoryPlatform(directory);
      const tiling = createTiling();
      const floating = createFloatingWindows(
        tiling.getWorkspaceBounds,
        () => [],
      );
      const creator = await effects.acquire(
        createViewRendering(
          directory,
          tiling,
          floating,
          platform.windows,
          directAppFrontends,
        ),
      );
      const bounds = { x: 0, y: 0, width: 640, height: 480 };
      const firstApp = testApp("com.example.first-render");
      const first = Effect.runSync(
        creator.createView(firstApp.id, firstApp, bounds, []),
      );
      jest
        .spyOn(first.view.webContents, "insertCSS")
        .mockImplementationOnce(async () => {
          inserting.release();
          await finishCss.promise;
          return "first-css";
        });
      jest.spyOn(first.view, "getBounds").mockImplementation(() => {
        if (first.view.webContents.isDestroyed())
          throw new Error("Object has been destroyed");
        return bounds;
      });
      await inserting.promise;
      if (closed) first.view.webContents.close();
      const secondApp = testApp("com.example.second-render");
      const second = Effect.runSync(
        creator.createView(secondApp.id, secondApp, bounds, []),
      );
      const css: string[] = [];
      jest
        .spyOn(second.view.webContents, "insertCSS")
        .mockImplementation(async (value) => {
          css.push(value);
          return "second-css";
        });
      jest
        .spyOn(second.view.webContents, "executeJavaScript")
        .mockImplementation(async (script) => {
          rendered.release(script);
          return undefined as never;
        });
      expect(await rendered.promise).toContain("window.frameReady = true;");
      expect(css).toEqual(
        expect.arrayContaining([
          "body { color: red; }",
          ".frame { display: flex; }",
        ]),
      );
    } finally {
      finishCss.release();
      jest.restoreAllMocks();
      await effects.dispose();
      await fs.rm(directory, { recursive: true, force: true });
    }
  },
);
