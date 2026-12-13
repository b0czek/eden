import * as fs from "node:fs/promises";
import * as path from "node:path";
import { expect, test } from "@playwright/test";
import { useElectronHost } from "../../../../../tests/electron/support/host.js";

const APP_ID = "com.eden.media-viewer";
/** A 40×30 green PNG. */
const PHOTO = Buffer.from(
  [
    "iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAACXBIWXMAAAABAAAAAQBPJcTW",
    "AAAAL0lEQVR4nO3NMQ0AMAgAsJFMCb5QhWEs8PG0BhrZ9S78k1UsFovFYrFYLBaLxSsDfrMB",
    "iInbDT8AAAAASUVORK5CYII=",
  ].join(""),
  "base64",
);
/** A 3-second, 32×24 VP8 WebM video without sound. */
const CLIP = Buffer.from(
  [
    "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAALCEU2bdLpN",
    "u4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggETTbuMU6uEHFO7a1Os",
    "ggKs7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrX",
    "sYMPQkBNgIRMYXZmV0GETGF2ZkSJiECncAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYgAAAAA",
    "AAAAAZyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhA7msoDgkLCBILqBGJqBAlWwhFW5gQES",
    "VMNn0HNzzWPAi2PFiAAAAAAAAAABZ8iYRaOHRU5DT0RFUkSHi0xhdmMgbGlidnB4Z8ihRaOI",
    "RFVSQVRJT05Eh5MwMDowMDowMy4wMDAwMDAwMDAAH0O2dUE+54EAo7yBAACAEAMAnQEqIAAY",
    "AABHCIWFiIWEiAICAnWqA/gD+gIIWUeHIP7Xlf/1OgZssg/6nT/+U9jivo/8oECjlYEA+gCx",
    "AQABEBAAGAAYWC/0AAhwAKOVgQH0ALEBAAEQEAAYABhYL/QACHAAo5WBAu4AsQEAARAQABgA",
    "GFgv9AAIcACjlYED6ACxAQABEBAAGAAYWC/0AAhwAKOVgQTiALEBAAEQEAAYABhYL/QACHAA",
    "o5WBBdwAsQEAARAQABgAGFgv9AAIcACjlYEG1gCxAQABEBAUYABhYL/QACHAAKOVgQfQALEB",
    "AAEQEAAYABhYL/QACHAAo5WBCMoAsQEAARAQABgAGFgv9AAIcACjlYEJxACxAQABEBAAGAAY",
    "WC/0AAhwAKOVgQq+ALEBAAEQEAAYABhYL/QACHAAHFO7a5G7j7OBALeK94EB8YIBaPCBAw==",
  ].join(""),
  "base64",
);

interface ShownMedia {
  title: string | null;
  failed: boolean;
  position: string | null;
  image: { src: string; width: number } | null;
  video: {
    src: string;
    readyState: number;
    width: number;
    currentTime: number;
  } | null;
}

type Host = ReturnType<ReturnType<typeof useElectronHost>>;

function shown(host: Host) {
  return host.evaluateApp(
    APP_ID,
    `(() => {
      const image = document.querySelector(".media-viewer__image img");
      const video = document.querySelector(".media-viewer__video video");
      return {
        title: document.getElementById("eden-app-frame-title-text")?.textContent ?? null,
        position: document.querySelector(".media-viewer__position")?.textContent ?? null,
        failed: document.querySelector(".media-viewer__failure") !== null,
        image: image && image.complete && image.naturalWidth > 0
          ? { src: image.src, width: image.naturalWidth }
          : null,
        video: video
          ? {
              src: video.src,
              readyState: video.readyState,
              width: video.videoWidth,
              currentTime: video.currentTime,
            }
          : null,
      };
    })()`,
  ) as Promise<ShownMedia>;
}

/** Sends trusted key input, as a physical keyboard does. */
function press(host: Host, keyCode: string) {
  return host.electronApp?.evaluate(
    ({ webContents }, input) => {
      const contents = webContents
        .getAllWebContents()
        .find((candidate) => candidate.getURL().includes(input.appId));
      if (!contents) throw new Error("Media Viewer view not found");
      contents.focus();
      contents.sendInputEvent({ type: "keyDown", keyCode: input.keyCode });
      contents.sendInputEvent({ type: "keyUp", keyCode: input.keyCode });
    },
    { appId: APP_ID, keyCode },
  );
}

function urlState(host: Host, url: string) {
  return host.evaluateApp(
    APP_ID,
    `fetch(${JSON.stringify(url)}, { method: "HEAD" }).then(() => "served", () => "rejected")`,
  );
}

async function openFile(host: Host, path: string) {
  await expect(
    host.executeHostCommand("file/open", {
      location: { volume: "home", path },
    }),
  ).resolves.toMatchObject({ success: true, appId: APP_ID });
}

test.describe
  .serial("Media Viewer", () => {
    const getHost = useElectronHost({ apps: [APP_ID] });

    test.beforeAll(async () => {
      const home = getHost().homeDirectory;
      const media = path.join(home, "Media");
      await fs.mkdir(media);
      await fs.writeFile(path.join(media, "01 photo.png"), PHOTO);
      await fs.writeFile(path.join(media, "02 clip.webm"), CLIP);
      await fs.writeFile(path.join(media, "10 photo.png"), PHOTO);
      await fs.writeFile(path.join(media, "05 notes.txt"), "not media");

      const mixed = path.join(home, "Mixed");
      await fs.mkdir(mixed);
      await fs.writeFile(path.join(mixed, "1.png"), PHOTO);
      await fs.writeFile(path.join(mixed, "2.png"), "not a picture");
      await fs.writeFile(path.join(mixed, "3.png"), PHOTO);
      await fs.writeFile(path.join(mixed, "4.png"), PHOTO);
      await fs.mkdir(path.join(mixed, "Trip.mov"));
    });

    test("opens a picture, steps through the folder, and releases files", async () => {
      const host = getHost();
      await openFile(host, "/Media/01 photo.png");

      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({
          title: "01 photo.png",
          position: "1 of 3",
          image: { src: expect.stringMatching(/^eden-file:/), width: 40 },
          video: null,
        });
      const photoUrl = (await shown(host)).image?.src ?? "";

      // Arrow keys move between pictures and open the video.
      await press(host, "Right");
      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({
          title: "02 clip.webm",
          position: "2 of 3",
          image: null,
          video: { src: expect.stringMatching(/^eden-file:/), width: 32 },
        });
      await expect
        .poll(async () => (await shown(host)).video?.readyState ?? 0)
        .toBeGreaterThanOrEqual(2);
      const videoUrl = (await shown(host)).video?.src ?? "";
      expect(videoUrl).not.toBe(photoUrl);
      await expect.poll(() => urlState(host, photoUrl)).toBe("rejected");
      expect(await urlState(host, videoUrl)).toBe("served");

      // While a video is shown, arrow keys seek instead of changing files.
      await host.evaluateApp(
        APP_ID,
        `(() => { const video = document.querySelector("video"); video.pause(); video.currentTime = 0; })()`,
      );
      await press(host, "Right");
      await expect
        .poll(async () => (await shown(host)).video?.currentTime ?? 0)
        .toBeGreaterThan(1.5);
      expect((await shown(host)).title).toBe("02 clip.webm");

      // The on-screen button and PageUp/PageDown change files in any mode.
      await host.evaluateApp(
        APP_ID,
        `document.querySelector(".media-viewer__nav--next").click()`,
      );
      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({
          title: "10 photo.png",
          position: "3 of 3",
          image: { src: expect.stringMatching(/^eden-file:/), width: 40 },
          video: null,
        });
      await expect.poll(() => urlState(host, videoUrl)).toBe("rejected");
      expect(
        await host.evaluateApp(
          APP_ID,
          `document.querySelector(".media-viewer__nav--next").disabled`,
        ),
      ).toBe(true);

      await press(host, "PageUp");
      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({ title: "02 clip.webm", position: "2 of 3" });
    });

    test("shows media full screen inside the app view", async () => {
      const host = getHost();
      const fullscreen = async () => {
        const app = (await host.evaluateApp(
          APP_ID,
          `(() => {
            const root = document.querySelector(".media-viewer");
            const stage = document.querySelector(".media-viewer__stage").getBoundingClientRect();
            const controls = document.querySelector(".media-viewer__controls");
            const top = parseFloat(getComputedStyle(document.body).paddingTop) || 0;
            return {
              fullscreen: root.classList.contains("media-viewer--fullscreen"),
              idle: root.classList.contains("media-viewer--idle"),
              toolbar: document.querySelector(".media-viewer__toolbar") !== null,
              fillsView:
                Math.round(stage.width) === document.documentElement.clientWidth &&
                Math.round(stage.top) === Math.round(top) &&
                Math.round(stage.bottom) === document.documentElement.clientHeight,
              controlsVisible: controls !== null && getComputedStyle(controls).opacity !== "0",
            };
          })()`,
        )) as Record<string, boolean>;
        const shellFullscreen = await host.electronApp?.evaluate(
          ({ BrowserWindow }) =>
            BrowserWindow.getAllWindows().some((window) =>
              window.isFullScreen(),
            ),
        );
        return { ...app, shellFullscreen };
      };

      await expect.poll(fullscreen).toMatchObject({
        fullscreen: false,
        toolbar: true,
        fillsView: false,
        shellFullscreen: false,
      });

      // F fills the app's own view; the system window does not change.
      await press(host, "F");
      await expect.poll(fullscreen).toMatchObject({
        fullscreen: true,
        toolbar: false,
        fillsView: true,
        shellFullscreen: false,
      });
      // Without pointer movement, the controls hide.
      await expect
        .poll(fullscreen, { timeout: 10_000 })
        .toMatchObject({ idle: true, controlsVisible: false });

      await press(host, "Escape");
      await expect.poll(fullscreen).toMatchObject({
        fullscreen: false,
        toolbar: true,
        controlsVisible: true,
        shellFullscreen: false,
      });
    });

    test("skips folders, broken pictures, and removed files", async () => {
      const host = getHost();
      const mixed = path.join(host.homeDirectory, "Mixed");
      await openFile(host, "/Mixed/1.png");

      // The Trip.mov folder is not listed.
      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({
          title: "1.png",
          position: "1 of 4",
          failed: false,
          image: { width: 40 },
        });

      await press(host, "Right");
      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({ title: "2.png", position: "2 of 4", failed: true });

      // A file removed after listing is skipped and left out of the listing.
      await fs.rm(path.join(mixed, "3.png"));
      await fs.writeFile(path.join(mixed, "5.png"), PHOTO);
      await press(host, "Right");
      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({ title: "2.png", position: "2 of 3", failed: true });

      // The next picture is not blamed for the broken one, and opening it
      // lists the new file.
      await press(host, "Right");
      await expect
        .poll(() => shown(host), { timeout: 15_000 })
        .toMatchObject({
          title: "4.png",
          position: "3 of 4",
          failed: false,
          image: { width: 40 },
        });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(await shown(host)).toMatchObject({
        title: "4.png",
        failed: false,
      });
    });
  });
