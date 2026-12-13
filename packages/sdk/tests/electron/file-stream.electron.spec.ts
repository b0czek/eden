import * as fs from "node:fs/promises";
import * as path from "node:path";
import { expect, test } from "@playwright/test";
import { APP_ID, REMOTE_APP_ID, REMOTE_DLC_ID } from "./support/fixtures";
import { useElectronHost } from "./support/host";

const sampleRate = 44_100;
const seconds = 60;

/** A mono 16-bit PCM WAV file with a quiet tone. */
function createWav(): Buffer {
  const samples = sampleRate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++)
    wav.writeInt16LE(
      Math.round(Math.sin((index / sampleRate) * 440 * 2 * Math.PI) * 1000),
      44 + index * 2,
    );
  return wav;
}

test.describe
  .serial("file stream URLs through Electron", () => {
    const getHost = useElectronHost({
      fixtures: ["integration", "remote-dlc"],
      launchFixture: true,
    });

    test("streams and seeks media from an open handle and rejects other views", async () => {
      const host = getHost();
      const wav = createWav();
      await fs.writeFile(path.join(host.homeDirectory, "tone.wav"), wav);
      await host.electronApp?.evaluate(({ session }) => {
        const integration = globalThis as typeof globalThis & {
          __fileStreamRanges?: (string | null)[];
        };
        integration.__fileStreamRanges = [];
        session.defaultSession.webRequest.onSendHeaders(
          { urls: ["eden-file://*/*"] },
          (details) => {
            integration.__fileStreamRanges?.push(
              details.requestHeaders.Range ?? null,
            );
          },
        );
      });

      const result = (await host.evaluateApp(
        APP_ID,
        `(async () => {
          const { fs } = window.edenClient;
          const withTimeout = (promise, label) => Promise.race([
            promise,
            new Promise((_, reject) => setTimeout(() => reject(new Error(label + " timed out")), 15000)),
          ]);
          const handle = await fs.open({ volume: "home", path: "/tone.wav" });
          const url = await fs.streamUrl(handle);
          const sameUrl = await fs.streamUrl(handle);
          const ranged = await fetch(url, { headers: { Range: "bytes=0-11" } });
          const rangedBytes = [...new Uint8Array(await ranged.arrayBuffer())];
          const tail = await fetch(url, { headers: { Range: "bytes=${wav.length - 2}-" } });
          const tailBytes = [...new Uint8Array(await tail.arrayBuffer())];
          const head = await fetch(url, { method: "HEAD" });

          const audio = document.createElement("audio");
          audio.preload = "metadata";
          document.body.append(audio);
          const event = (name) => new Promise((resolve, reject) => {
            audio.addEventListener(name, resolve, { once: true });
            audio.addEventListener("error", () => reject(new Error("media error " + audio.error?.code + ": " + audio.error?.message)), { once: true });
          });
          const metadata = event("loadedmetadata");
          audio.src = url;
          await withTimeout(metadata, "metadata");
          const seeked = event("seeked");
          audio.currentTime = ${seconds - 2};
          await withTimeout(seeked, "seek");
          const canPlay = audio.readyState >= 2 ? Promise.resolve() : event("canplay");
          await withTimeout(canPlay, "canplay");
          return {
            url,
            sameUrl,
            handle,
            rangedStatus: ranged.status,
            contentRange: ranged.headers.get("content-range"),
            contentType: ranged.headers.get("content-type"),
            rangedBytes,
            tailStatus: tail.status,
            tailBytes,
            headStatus: head.status,
            headLength: head.headers.get("content-length"),
            acceptRanges: head.headers.get("accept-ranges"),
            duration: audio.duration,
            currentTime: audio.currentTime,
            readyState: audio.readyState,
          };
        })()`,
      )) as {
        url: string;
        sameUrl: string;
        handle: { handleId: string };
        rangedStatus: number;
        contentRange: string;
        contentType: string;
        rangedBytes: number[];
        tailStatus: number;
        tailBytes: number[];
        headStatus: number;
        headLength: string;
        acceptRanges: string;
        duration: number;
        currentTime: number;
        readyState: number;
      };

      expect(result.url).toMatch(/^eden-file:\/\/stream\/[A-Za-z0-9_-]{43}$/);
      expect(result.sameUrl).toBe(result.url);
      expect(result).toMatchObject({
        rangedStatus: 206,
        contentRange: `bytes 0-11/${wav.length}`,
        contentType: "audio/wav",
        rangedBytes: [...wav.subarray(0, 12)],
        tailStatus: 206,
        tailBytes: [...wav.subarray(wav.length - 2)],
        headStatus: 200,
        headLength: String(wav.length),
        acceptRanges: "bytes",
      });
      expect(result.duration).toBeCloseTo(seconds, 1);
      expect(result.currentTime).toBeCloseTo(seconds - 2, 0);
      expect(result.readyState).toBeGreaterThanOrEqual(2);

      // The media element requested byte ranges rather than the whole file.
      const ranges = (await host.electronApp?.evaluate(({ session }) => {
        session.defaultSession.webRequest.onSendHeaders(null);
        return (
          globalThis as typeof globalThis & {
            __fileStreamRanges?: (string | null)[];
          }
        ).__fileStreamRanges;
      })) as (string | null)[];
      const seekStart = (seconds - 2) * sampleRate * 2;
      expect(
        ranges.some((range) => {
          const start = Number(range?.match(/^bytes=(\d+)-/)?.[1] ?? -1);
          return start > 0 && start <= seekStart + 44 && start > seekStart / 2;
        }),
      ).toBe(true);

      // The URL is bound to the app view that requested it.
      await expect(
        host.foundation.evaluate(async (url) => {
          await fetch(url);
        }, result.url),
      ).rejects.toThrow();

      const afterClose = await host.evaluateApp(
        APP_ID,
        `(async () => {
          await window.edenClient.fs.close(${JSON.stringify(result.handle)});
          try {
            await fetch(${JSON.stringify(result.url)});
            return "served";
          } catch {
            return "rejected";
          }
        })()`,
      );
      expect(afterClose).toBe("rejected");
    });

    test("serves suffix ranges to an HTTP development frontend", async () => {
      const host = getHost();
      const data = Buffer.alloc(1000);
      for (let index = 0; index < data.length; index++)
        data[index] = index % 256;
      await fs.writeFile(path.join(host.homeDirectory, "remote.bin"), data);
      await host.executeHostCommand("process/launch", { appId: REMOTE_APP_ID });
      await expect
        .poll(() =>
          host.electronApp?.evaluate(
            ({ webContents }, url) =>
              webContents
                .getAllWebContents()
                .some((candidate) => candidate.getURL() === url),
            host.remoteUrl,
          ),
        )
        .toBe(true);

      const result = await host.electronApp?.evaluate(
        async ({ webContents }, { url, dlcId }) => {
          const contents = webContents
            .getAllWebContents()
            .find((candidate) => candidate.getURL() === url);
          if (!contents) throw new Error("Remote app view not found");
          return contents.executeJavaScript(`(async () => {
            const { dlcs } = await window.edenAPI.shellCommand("package/self", {});
            const resource = dlcs.find((candidate) => candidate.manifest.id === ${JSON.stringify(dlcId)});
            const dlcUrl = new URL(resource.manifest.contributions[0].metadata.entry, resource.rootUrl).href;
            const handle = await window.edenAPI.shellCommand("fs/open", {
              location: { volume: "home", path: "/remote.bin" },
            });
            const fileUrl = await window.edenAPI.shellCommand("fs/stream-url", { handle });
            const describe = async (target) => {
              const response = await fetch(target, { headers: { Range: "bytes=-5" } });
              return {
                status: response.status,
                acceptRanges: response.headers.get("accept-ranges"),
                contentRange: response.headers.get("content-range"),
                bytes: [...new Uint8Array(await response.arrayBuffer())],
              };
            };
            return { origin: location.origin, dlc: await describe(dlcUrl), file: await describe(fileUrl) };
          })()`);
        },
        { url: host.remoteUrl, dlcId: REMOTE_DLC_ID },
      );
      const entry = Buffer.from('export default "loaded-from-remote-host";');
      expect(result?.origin).toMatch(/^http:\/\/127\.0\.0\.1:/);
      expect(result?.dlc).toEqual({
        status: 206,
        acceptRanges: "bytes",
        contentRange: `bytes ${entry.length - 5}-${entry.length - 1}/${entry.length}`,
        bytes: [...entry.subarray(entry.length - 5)],
      });
      expect(result?.file).toEqual({
        status: 206,
        acceptRanges: "bytes",
        contentRange: "bytes 995-999/1000",
        bytes: [...data.subarray(995)],
      });
    });
  });
