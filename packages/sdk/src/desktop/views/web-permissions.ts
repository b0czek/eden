import * as Effect from "effect/Effect";
import type { WebPermissionPort } from "../../platform/ports/types";
import type { Views } from "./service";

/**
 * Browser permissions that every app view has. Eden denies all others, such as
 * the camera, the microphone, location, and reading the clipboard.
 */
const APP_PERMISSIONS: ReadonlySet<string> = new Set([
  // Copy after a user action.
  "clipboard-sanitized-write",
  "fullscreen",
  // Eden does not control network access.
  "local-network",
  "local-network-access",
  "loopback-network",
]);

/** Answer the browser permission requests of all windows in Eden's session. */
export const restrictWebPermissions = (
  views: Pick<Views, "getViewIdByWebContentsId">,
  permissions: WebPermissionPort,
) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      permissions.decide(
        ({ permission, webContentsId }) =>
          APP_PERMISSIONS.has(permission) &&
          webContentsId !== undefined &&
          views.getViewIdByWebContentsId(webContentsId) !== undefined,
      ),
    ),
    (stop) => Effect.sync(stop),
  );
