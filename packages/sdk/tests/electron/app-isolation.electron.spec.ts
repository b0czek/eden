import * as fs from "node:fs/promises";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { REDIRECTED_APP_ID, REMOTE_APP_ID } from "./support/fixtures";
import { type ElectronPage, useElectronHost } from "./support/host";

const ISOLATED_ID = "com.eden.integration.isolated";
// Without care, a URL parser reads a host that ends in a number as an IP address.
const NEIGHBOUR_ID = "com.eden.integration.neighbour.2";
const ADDON_ID = "com.eden.integration.isolated.addon";
/** Serve another web site to `visit`, which receives its address and visitor count. */
async function withWebsite(
  visit: (url: string, visits: () => number) => Promise<void>,
) {
  let count = 0;
  const server = http.createServer((_request, response) => {
    count += 1;
    response.writeHead(200, {
      "Content-Type": "text/html",
      "Access-Control-Allow-Origin": "*",
    });
    response.end("<!doctype html><title>Website</title>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await visit(`http://127.0.0.1:${port}/`, () => count);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

const OUTSIDE = "globalThis.outside = 1;";

/** Try to read or load a URL in every way that a page has, without leaving it. */
const readFromPage = (page: ElectronPage, url: string) =>
  page.evaluate(async (target) => {
    const settle = (
      start: (loaded: (value: unknown) => void, failed: () => void) => void,
    ) =>
      new Promise((resolve) => {
        // Chromium reports nothing for some refused loads.
        setTimeout(() => resolve("refused"), 1500);
        start(resolve, () => resolve("refused"));
      });
    const element = (tag: "script" | "iframe" | "img" | "link") =>
      settle((loaded, failed) => {
        const node = document.createElement(tag);
        node.onload = () => {
          if (!(node instanceof HTMLIFrameElement)) return loaded("loaded");
          try {
            const text = node.contentDocument?.body.innerText;
            loaded(text || "refused");
          } catch {
            loaded("refused");
          }
        };
        node.onerror = failed;
        if (node instanceof HTMLLinkElement) {
          node.rel = "stylesheet";
          node.href = target;
        } else node.src = target;
        document.body.append(node);
      });
    const results = {
      fetch: await fetch(target).then(
        (response) => (response.ok ? response.text() : "refused"),
        () => "refused",
      ),
      xhr: await settle((loaded, failed) => {
        const request = new XMLHttpRequest();
        request.onload = () =>
          request.status >= 400 ? failed() : loaded(request.responseText);
        request.onerror = failed;
        request.open("GET", target);
        request.send();
      }),
      import: await import(target).then(
        () => "loaded",
        () => "refused",
      ),
      script: await element("script"),
      iframe: await element("iframe"),
      image: await element("img"),
      style: await element("link"),
      worker: await settle((loaded, failed) => {
        try {
          const worker = new Worker(target);
          worker.onerror = failed;
          setTimeout(() => loaded("running"), 1000);
        } catch {
          failed();
        }
      }),
    };
    return Object.entries(results)
      .filter(([, result]) => result !== "refused")
      .map(([way]) => way);
  }, url);

/** Read URLs from a worker of the app; returns the ways that succeeded. */
const readFromWorker = (page: ElectronPage, urls: Record<string, string>) =>
  page.evaluate(
    (targets) =>
      new Promise<string[]>((resolve, reject) => {
        const worker = new Worker(new URL("assets/worker.js", location.href));
        worker.onmessage = ({ data }) =>
          resolve(Object.keys(data).filter((way) => data[way] !== "refused"));
        worker.onerror = () => reject(new Error("The worker did not start"));
        worker.postMessage(targets);
      }),
    urls,
  );

test.describe
  .serial("app isolation through Electron", () => {
    const getHost = useElectronHost({
      fixtures: ["remote-dlc"],
      additionalAppsDirectory: path.join(__dirname, "fixtures/isolation"),
    });
    let page: ElectronPage;
    let neighbour: ElectronPage;
    let outsideUrl: string;

    test.beforeAll(async () => {
      const host = getHost();
      const outside = path.join(host.root, "outside.js");
      await fs.writeFile(outside, OUTSIDE);
      outsideUrl = pathToFileURL(outside).href;
      page = await host.launchApp(ISOLATED_ID);
      neighbour = await host.launchApp(NEIGHBOUR_ID);
    });

    test("loads an app's own files", async () => {
      await expect
        .poll(() => page.evaluate("window.loaded"))
        .toEqual({ module: "module", wasm: 42 });
      const own = await page.evaluate(async () => {
        const picture = document.getElementById("picture") as HTMLImageElement;
        await picture.decode();
        const part = await fetch("./assets/dependency.js", {
          headers: { Range: "bytes=0-5" },
        });
        return {
          width: picture.naturalWidth,
          style: getComputedStyle(document.body).getPropertyValue("--loaded"),
          part: [part.status, await part.text()],
        };
      });
      expect(own).toEqual({ width: 7, style: "yes", part: [206, "export"] });
      expect(await readFromWorker(page, { own: "dependency.js" })).toEqual([
        "fetch own",
      ]);
      // The neighbour's policy admits only its own address.
      expect(await neighbour.evaluate("window.neighbour")).toBe("private");
    });

    test("keeps files outside the package from the page and its workers", async () => {
      const server = http.createServer((_request, response) => {
        response.writeHead(302, {
          Location: outsideUrl,
          "Access-Control-Allow-Origin": "*",
        });
        response.end();
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      try {
        const { port } = server.address() as AddressInfo;
        const redirect = `http://127.0.0.1:${port}/`;
        expect(await readFromPage(page, outsideUrl)).toEqual([]);
        expect(await readFromPage(page, redirect)).toEqual([]);
        expect(
          await readFromWorker(page, { file: outsideUrl, redirect }),
        ).toEqual([]);
      } finally {
        server.close();
      }
    });

    test("keeps files outside the package from add-on code", async () => {
      const result = await page.evaluate(
        async ({ addonId, target }) => {
          const { dlcs } = await window.edenAPI.shellCommand(
            "package/self",
            {},
          );
          const addon = dlcs.find(({ manifest }) => manifest.id === addonId);
          if (!addon) throw new Error("Add-on not found");
          const module = await import(new URL("entry.mjs", addon.rootUrl).href);
          return {
            own: module.own,
            outside: await module.read(target),
            escaped: await module.read(
              new URL("%2e%2e/%2e%2e/outside.js", addon.rootUrl).href,
            ),
          };
        },
        { addonId: ADDON_ID, target: outsideUrl },
      );
      expect(result).toEqual({
        own: "add-on asset",
        outside: "refused",
        escaped: "refused",
      });
    });

    test("does not follow links or paths out of the package", async () => {
      const { root } = getHost();
      await fs.symlink(
        path.join(root, "outside.js"),
        path.join(root, "dist/apps/prebuilt", ISOLATED_ID, "link.js"),
      );
      const up = "..%2f..%2f..%2f..%2foutside.js";
      const escapes = await page.evaluate(
        (encoded) => ({
          link: new URL("link.js", location.href).href,
          encoded: new URL(encoded, location.href).href,
        }),
        up,
      );
      expect(await readFromPage(page, escapes.link)).toEqual([]);
      expect(await readFromPage(page, escapes.encoded)).toEqual([]);
      expect(await readFromWorker(page, escapes)).toEqual([]);
    });

    test("does not open files in the app's window or in a new one", async () => {
      const address = page.url();
      const opened = await page.evaluate((target) => {
        const child = window.open(target);
        location.href = target;
        return child !== null;
      }, outsideUrl);
      expect(opened).toBe(false);
      // A refused navigation has no event; a permitted one commits well before this.
      await page.waitForTimeout(500);
      expect(page.url()).toBe(address);
    });

    for (const kind of ["local", "remote"] as const)
      test(`keeps the window of a ${kind} app at its own address`, async () => {
        const target =
          kind === "local"
            ? page
            : await getHost().launchApp(REMOTE_APP_ID, getHost().remoteUrl);
        const start = target.url();
        await withWebsite(async (website, visits) => {
          await target.evaluate((url) => {
            location.href = url;
          }, website);
          await target.waitForTimeout(500);
          await target.evaluate((url) => {
            const link = document.createElement("a");
            link.href = url;
            document.body.append(link);
            link.click();
          }, website);
          await target.waitForTimeout(500);
          if (kind === "remote") {
            await target.evaluate((url) => {
              location.href = `/redirect?to=${encodeURIComponent(url)}`;
            }, website);
            await target.waitForTimeout(500);
          }
          expect(target.url()).toBe(start);
          expect(visits()).toBe(0);
        });

        // Pages at the app's own address still open.
        await target.evaluate(() => {
          location.href = `${location.pathname}?next`;
        });
        await expect.poll(() => target.url()).toBe(`${start}?next`);
        await target.evaluate(() => history.back());
        await expect.poll(() => target.url()).toBe(start);
        expect(await target.evaluate("typeof window.edenAPI")).toBe("object");
        if (kind === "remote")
          await getHost().executeHostCommand("process/stop", {
            appId: REMOTE_APP_ID,
          });
      });

    test("keeps a remote app at the origin that its first load reaches", async () => {
      const host = getHost();
      const reached = `http://localhost:${new URL(host.remoteUrl ?? "").port}/`;
      const target = await host.launchApp(REDIRECTED_APP_ID, reached);
      // The frame has the button that closes the window.
      await expect
        .poll(() => target.evaluate("typeof window.edenFrame?.close"))
        .toBe("function");
      await withWebsite(async (website, visits) => {
        for (const address of [
          website,
          `${reached}redirect?to=${encodeURIComponent(website)}`,
        ]) {
          await target.evaluate((url) => {
            location.href = url;
          }, address);
          await target.waitForTimeout(500);
        }
        expect(target.url()).toBe(reached);
        expect(visits()).toBe(0);
      });
    });

    test("keeps one app's package from another app", async () => {
      const guesses = await page.evaluate(
        ({ other, host }) => ({
          sibling: new URL(`../${other}/private.js`, location.href).href,
          address: `eden-app://${host}/private.js`,
          swapped: new URL("private.js", location.href).href.replace(
            `//${location.host}/`,
            `//${host}/`,
          ),
        }),
        { other: NEIGHBOUR_ID, host: new URL(neighbour.url()).host },
      );
      for (const guess of Object.values(guesses))
        expect(await readFromPage(page, guess)).toEqual([]);
      expect(await readFromWorker(page, guesses)).toEqual([]);

      // Even the neighbour's real address serves only the neighbour's window.
      const real = new URL("private.js", neighbour.url()).href;
      expect(await readFromPage(page, real)).toEqual([]);
    });

    test("does not serve add-ons to a worker that has no address for them", async () => {
      const guess = `eden-dlc://resource/guess/${ADDON_ID}/own.txt`;
      expect(await readFromWorker(page, { guess })).toEqual([]);
    });

    test("keeps storage per app and across launches", async () => {
      const read = (target: ElectronPage) =>
        target.evaluate(async () => ({
          local: localStorage.getItem("note"),
          databases: (await indexedDB.databases()).map(({ name }) => name),
        }));
      await page.evaluate(
        () =>
          new Promise<void>((resolve, reject) => {
            localStorage.setItem("note", "mine");
            const request = indexedDB.open("notes");
            request.onsuccess = () => {
              request.result.close();
              resolve();
            };
            request.onerror = () => reject(request.error);
          }),
      );
      expect(await read(neighbour)).toEqual({ local: null, databases: [] });

      const host = getHost();
      await host.executeHostCommand("process/stop", { appId: ISOLATED_ID });
      page = await host.launchApp(ISOLATED_ID);
      expect(await read(page)).toEqual({ local: "mine", databases: ["notes"] });
    });

    for (const kind of ["local", "remote"] as const)
      test(`refuses device access and permits copying, fullscreen, and the network in a ${kind} app`, async () => {
        const target =
          kind === "local"
            ? page
            : await getHost().launchApp(REMOTE_APP_ID, getHost().remoteUrl);
        await target.bringToFront();
        const result = await target.evaluate(async () => {
          const outcome = (work: Promise<unknown>) =>
            work.then(
              () => "allowed",
              (error: Error) => error.name,
            );
          return {
            camera: await outcome(
              navigator.mediaDevices.getUserMedia({ video: true }),
            ),
            microphone: await outcome(
              navigator.mediaDevices.getUserMedia({ audio: true }),
            ),
            clipboardRead: await outcome(navigator.clipboard.readText()),
            notifications: await Notification.requestPermission(),
            clipboardWrite: await outcome(
              navigator.clipboard.writeText("copy"),
            ),
          };
        });
        expect(result).toEqual({
          camera: "NotAllowedError",
          microphone: "NotAllowedError",
          clipboardRead: "NotAllowedError",
          notifications: "denied",
          clipboardWrite: "allowed",
        });

        const fullscreen = await target.evaluate(async () => {
          await document.documentElement.requestFullscreen();
          const shown = document.fullscreenElement !== null;
          await document.exitFullscreen();
          return shown;
        });
        expect(fullscreen).toBe(true);
        await withWebsite(async (website) => {
          const fromPage = await target.evaluate(
            async (url) => (await fetch(url)).status,
            website,
          );
          expect(fromPage).toBe(200);
          if (kind === "local")
            expect(await readFromWorker(target, { website })).toContain(
              "fetch website",
            );
        });
      });
  });
