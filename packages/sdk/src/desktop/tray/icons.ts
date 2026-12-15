import * as path from "node:path";
import * as Effect from "effect/Effect";
import type { PackageCatalog } from "../../applications/packages/catalog";
import { io } from "../../platform/filesystem/native-io";
import { TrayIconInvalid } from "./errors";

/** The largest SVG data URL, or SVG file in an app, that a tray icon can use. */
export const TRAY_ICON_MAX_BYTES = 64 * 1024;

const SVG_DATA_URL = /^data:image\/svg\+xml(;[\w.-]+=[\w.-]+)*(;base64)?,/i;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function svgDataUrl(content: Buffer) {
  return `data:image/svg+xml;base64,${content.toString("base64")}`;
}

/** Return the icon as a base64 SVG data URL; read a path from the app package. */
export function resolveTrayIcon(
  catalog: Pick<PackageCatalog, "resolveContainedPath">,
  appId: string,
  itemId: string,
  icon: string,
): Effect.Effect<string, TrayIconInvalid> {
  const invalid = (message: string, cause?: unknown) =>
    new TrayIconInvalid({ appId, itemId, message, cause });
  if (icon.startsWith("data:")) {
    const header = SVG_DATA_URL.exec(icon);
    if (!header)
      return Effect.fail(invalid("Tray icon data URL must be image/svg+xml"));
    if (icon.length > TRAY_ICON_MAX_BYTES)
      return Effect.fail(
        invalid(`Tray icon data URL exceeds ${TRAY_ICON_MAX_BYTES} bytes`),
      );
    const body = icon.slice(header[0].length);
    // The shell can put base64 data in CSS without escaping it.
    if (header[2])
      return BASE64.test(body)
        ? Effect.succeed(icon)
        : Effect.fail(invalid("Tray icon data URL is malformed"));
    return Effect.try({
      try: () => svgDataUrl(Buffer.from(decodeURIComponent(body))),
      catch: (cause) => invalid("Tray icon data URL is malformed", cause),
    });
  }
  if (path.extname(icon).toLowerCase() !== ".svg")
    return Effect.fail(
      invalid("Tray icon must be an SVG data URL or a path to an .svg file"),
    );
  return Effect.gen(function* () {
    const file = yield* catalog.resolveContainedPath(appId, icon);
    const stats = yield* io.stat(file);
    if (!stats.isFile() || stats.size > TRAY_ICON_MAX_BYTES)
      return yield* Effect.fail(
        invalid(
          `Tray icon must be a file of at most ${TRAY_ICON_MAX_BYTES} bytes`,
        ),
      );
    return svgDataUrl(yield* io.readFile(file));
  }).pipe(
    Effect.catchTags({
      PackageResourceError: (error) =>
        Effect.fail(invalid(`Tray icon not found: ${error.message}`, error)),
      FilesystemIoFailed: (error) =>
        Effect.fail(invalid("Tray icon file is not readable", error)),
    }),
  );
}
