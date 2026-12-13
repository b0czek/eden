import fs from "node:fs/promises";
import * as path from "node:path";
import type { FilesystemHandle, RuntimeAppManifest } from "@edenapp/types";
import type { CommandCallerContext } from "../../../src/core/execution/context";
import type { ViewInfo } from "../../../src/desktop/views/types";
import type { PlatformProtocolResponse } from "../../../src/platform/ports/types";
import { createTestCaller } from "../../support/callers";
import { createTestEden, type TestEden } from "../../support/create-test-eden";
import { registerTestVolume } from "../../support/filesystem";

const scheme = "eden-file";

async function readBody(response: PlatformProtocolResponse) {
  if (!response.body) return undefined;
  return Buffer.from(await new Response(response.body).arrayBuffer());
}

describe("file stream URLs", () => {
  let eden: TestEden;
  let caller: CommandCallerContext;
  let root: string;
  let view: ViewInfo;
  let viewCaller: CommandCallerContext;
  const appId = "com.example.stream-urls";
  const location = { volume: "media", path: "/clip.webm" };
  const contents = Buffer.alloc(600_000);
  for (let index = 0; index < contents.length; index++)
    contents[index] = index % 251;

  const execute = <T = unknown>(
    command: string,
    args: unknown,
    owner = viewCaller,
  ) => eden.complete<T>(command, args, owner);
  const request = (
    url: string,
    options: {
      method?: string;
      webContentsId?: number;
      headers?: Record<string, string>;
    } = {},
  ) =>
    eden.platform.requestResource(scheme, {
      url,
      method: options.method ?? "GET",
      webContentsId:
        "webContentsId" in options
          ? options.webContentsId
          : view.view.webContents.id,
      headers: options.headers,
    });

  beforeEach(async () => {
    eden = await createTestEden();
    const { user, caller: owner } = await createTestCaller(eden, appId, [
      "fs/read",
      "process/manage",
    ]);
    await eden.runtime.effects.run(
      eden.runtime.sessions.login(user.username, "password"),
    );
    caller = owner;
    root = await registerTestVolume(eden, {
      id: "media",
      label: "Media",
      kind: "removable",
    });
    await fs.writeFile(path.join(root, "clip.webm"), contents);
    eden.runtime.services.installedPackages.register({
      kind: "app",
      id: appId,
      name: "Stream URLs",
      version: "1.0.0",
      frontend: { entry: "index.html" },
      window: {
        mode: "floating",
        injections: { appFrame: "none", css: "none" },
      },
      isPrebuilt: false,
      isDevelopment: false,
      isCore: false,
      isRestricted: false,
      resolvedGrants: [],
    } as RuntimeAppManifest);
    await eden.complete("process/launch", { appId }, caller);
    view = eden.getAppView(appId);
    viewCaller = { ...caller, webContentsId: view.view.webContents.id };
  });

  afterEach(async () => {
    await eden?.dispose();
  });

  it("serves full, partial, suffix, and unsatisfiable ranges from an open handle", async () => {
    const handle = await execute<FilesystemHandle>("fs/open", { location });
    const url = await execute<string>("fs/stream-url", { handle });
    expect(url).toMatch(/^eden-file:\/\/stream\/[A-Za-z0-9_-]{43}$/);
    expect(await execute<string>("fs/stream-url", { handle })).toBe(url);

    // The handle keeps serving the opened file after the path is replaced.
    await fs.rm(path.join(root, "clip.webm"));
    await fs.writeFile(path.join(root, "clip.webm"), "replacement");

    const full = await request(url);
    expect(full).toMatchObject({
      status: 200,
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Length": String(contents.length),
        "Content-Type": "video/webm",
      },
    });
    expect((await readBody(full))?.equals(contents)).toBe(true);

    const partial = await request(url, {
      headers: { Range: "bytes=300000-" },
    });
    expect(partial).toMatchObject({
      status: 206,
      headers: {
        "Content-Length": "300000",
        "Content-Range": `bytes 300000-599999/${contents.length}`,
      },
    });
    expect((await readBody(partial))?.equals(contents.subarray(300_000))).toBe(
      true,
    );

    const suffix = await request(url, { headers: { range: "bytes=-10" } });
    expect(suffix.headers?.["Content-Range"]).toBe(
      `bytes 599990-599999/${contents.length}`,
    );
    expect((await readBody(suffix))?.equals(contents.subarray(599_990))).toBe(
      true,
    );

    const head = await request(url, {
      method: "HEAD",
      headers: { range: "bytes=0-99" },
    });
    expect(head).toMatchObject({
      status: 206,
      headers: { "Content-Length": "100" },
    });
    expect(head.body).toBeUndefined();

    const unsatisfiable = await request(url, {
      headers: { range: "bytes=600000-" },
    });
    expect(unsatisfiable).toMatchObject({
      status: 416,
      headers: { "Content-Range": `bytes */${contents.length}` },
    });
    expect(unsatisfiable.body).toBeUndefined();
  });

  it("authorizes only reads from the view that received the URL", async () => {
    const handle = await execute<FilesystemHandle>("fs/open", { location });
    const url = await execute<string>("fs/stream-url", { handle });

    await expect(request(url, { method: "POST" })).resolves.toEqual({
      status: 403,
    });
    await expect(
      request(url, { webContentsId: view.view.webContents.id + 1 }),
    ).resolves.toEqual({ status: 403 });
    await expect(request(url, { webContentsId: undefined })).resolves.toEqual({
      status: 403,
    });
    await expect(
      request(`${url.slice(0, -1)}${url.endsWith("A") ? "B" : "A"}`),
    ).resolves.toEqual({ status: 403 });

    // A backend caller of the same app can use the handle but not create a URL.
    await expect(execute("fs/stream-url", { handle }, caller)).rejects.toThrow(
      /only to app views/,
    );
  });

  it("revokes the URL when the handle closes or the view is removed", async () => {
    const handle = await execute<FilesystemHandle>("fs/open", { location });
    const url = await execute<string>("fs/stream-url", { handle });
    await expect(request(url)).resolves.toMatchObject({ status: 200 });
    await execute("fs/close", { handle });
    await expect(request(url)).resolves.toEqual({ status: 403 });
    await expect(execute("fs/stream-url", { handle })).rejects.toThrow(
      /unavailable/,
    );

    const reopened = await execute<FilesystemHandle>("fs/open", { location });
    const reopenedUrl = await execute<string>("fs/stream-url", {
      handle: reopened,
    });
    expect(reopenedUrl).not.toBe(url);
    await eden.runtime.effects.run(
      eden.runtime.services.views.removeView(view.id),
    );
    await expect(request(reopenedUrl)).resolves.toEqual({ status: 403 });
  });

  it("declares the detected media type of a file without a known extension", async () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAL0lEQVR4nO3NMQ0AMAgAsJFMCb5QhWEs8PG0BhrZ9S78k1UsFovFYrFYLBaLxSsDfrMBiInbDT8AAAAASUVORK5CYII=",
      "base64",
    );
    await fs.writeFile(path.join(root, "photo"), png);
    await fs.writeFile(path.join(root, "page.data"), "<!doctype html><p>hi");
    await fs.writeFile(path.join(root, "empty"), "");
    const typeOf = async (name: string) => {
      const handle = await execute<FilesystemHandle>("fs/open", {
        location: { volume: "media", path: `/${name}` },
      });
      const url = await execute<string>("fs/stream-url", { handle });
      const response = await request(url, { headers: { Range: "bytes=0-7" } });
      return {
        type: response.headers?.["Content-Type"],
        bytes: await readBody(response),
      };
    };

    const photo = await typeOf("photo");
    expect(photo.type).toBe("image/png");
    expect(photo.bytes?.equals(png.subarray(0, 8))).toBe(true);
    // Only media types are declared; other content stays opaque.
    expect((await typeOf("page.data")).type).toBe("application/octet-stream");
    expect((await typeOf("empty")).type).toBe("application/octet-stream");
  });
});
