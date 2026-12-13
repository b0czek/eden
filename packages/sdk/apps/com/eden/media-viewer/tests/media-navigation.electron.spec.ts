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
  position: string | null;
  image: { src: string; width: number } | null;
  video: {
    src: string;
    readyState: number;
    width: number;
    currentTime: number;
  } | null;
}

test.describe
  .serial("Media Viewer", () => {
    const getHost = useElectronHost({ apps: [APP_ID] });

    test.beforeAll(async () => {
      const folder = path.join(getHost().homeDirectory, "Media");
      await fs.mkdir(folder);
      await fs.writeFile(path.join(folder, "01 photo.png"), PHOTO);
      await fs.writeFile(path.join(folder, "02 clip.webm"), CLIP);
      await fs.writeFile(path.join(folder, "10 photo.png"), PHOTO);
      await fs.writeFile(path.join(folder, "05 notes.txt"), "not media");
    });

    test("opens a picture, steps through the folder, and releases files", async () => {
      const host = getHost();
      const shown = () =>
        host.evaluateApp(
          APP_ID,
          `(() => {
            const image = document.querySelector(".media-viewer__image img");
            const video = document.querySelector(".media-viewer__video video");
            return {
              title: document.getElementById("eden-app-frame-title-text")?.textContent ?? null,
              position: document.querySelector(".media-viewer__position")?.textContent ?? null,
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
      // Sends trusted key input, as a physical keyboard does.
      const press = (keyCode: string) =>
        host.electronApp?.evaluate(
          ({ webContents }, input) => {
            const contents = webContents
              .getAllWebContents()
              .find((candidate) => candidate.getURL().includes(input.appId));
            if (!contents) throw new Error("Media Viewer view not found");
            contents.focus();
            contents.sendInputEvent({
              type: "keyDown",
              keyCode: input.keyCode,
            });
            contents.sendInputEvent({ type: "keyUp", keyCode: input.keyCode });
          },
          { appId: APP_ID, keyCode },
        );
      const urlState = (url: string) =>
        host.evaluateApp(
          APP_ID,
          `fetch(${JSON.stringify(url)}, { method: "HEAD" }).then(() => "served", () => "rejected")`,
        );

      await expect(
        host.executeHostCommand("file/open", {
          location: { volume: "home", path: "/Media/01 photo.png" },
        }),
      ).resolves.toMatchObject({ success: true, appId: APP_ID });

      await expect.poll(shown, { timeout: 15_000 }).toMatchObject({
        title: "01 photo.png",
        position: "1 of 3",
        image: { src: expect.stringMatching(/^eden-file:/), width: 40 },
        video: null,
      });
      const photoUrl = (await shown()).image?.src ?? "";

      // Arrow keys move between pictures and open the video.
      await press("Right");
      await expect.poll(shown, { timeout: 15_000 }).toMatchObject({
        title: "02 clip.webm",
        position: "2 of 3",
        image: null,
        video: { src: expect.stringMatching(/^eden-file:/), width: 32 },
      });
      await expect
        .poll(async () => (await shown()).video?.readyState ?? 0)
        .toBeGreaterThanOrEqual(2);
      const videoUrl = (await shown()).video?.src ?? "";
      expect(videoUrl).not.toBe(photoUrl);
      await expect.poll(() => urlState(photoUrl)).toBe("rejected");
      expect(await urlState(videoUrl)).toBe("served");

      // While a video is shown, arrow keys seek instead of changing files.
      await host.evaluateApp(
        APP_ID,
        `(() => { const video = document.querySelector("video"); video.pause(); video.currentTime = 0; })()`,
      );
      await press("Right");
      await expect
        .poll(async () => (await shown()).video?.currentTime ?? 0)
        .toBeGreaterThan(1.5);
      expect((await shown()).title).toBe("02 clip.webm");

      // The on-screen button and PageUp/PageDown change files in any mode.
      await host.evaluateApp(
        APP_ID,
        `document.querySelector(".media-viewer__nav--next").click()`,
      );
      await expect.poll(shown, { timeout: 15_000 }).toMatchObject({
        title: "10 photo.png",
        position: "3 of 3",
        image: { src: expect.stringMatching(/^eden-file:/), width: 40 },
        video: null,
      });
      await expect.poll(() => urlState(videoUrl)).toBe("rejected");
      expect(
        await host.evaluateApp(
          APP_ID,
          `document.querySelector(".media-viewer__nav--next").disabled`,
        ),
      ).toBe(true);

      await press("PageUp");
      await expect
        .poll(shown, { timeout: 15_000 })
        .toMatchObject({ title: "02 clip.webm", position: "2 of 3" });

      const fullscreen = () =>
        host.evaluateApp(
          APP_ID,
          `document.fullscreenElement?.classList.contains("media-viewer") ?? false`,
        );
      // F and Esc enter and leave full screen.
      await press("F");
      await expect.poll(fullscreen).toBe(true);
      await press("Escape");
      await expect.poll(fullscreen).toBe(false);
    });
  });
