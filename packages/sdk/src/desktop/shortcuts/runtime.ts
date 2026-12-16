import * as Effect from "effect/Effect";
import { Permissions } from "../../core/ipc/permissions";
import { IpcTransport } from "../../core/ipc/transport";
import { createShortcutController } from "./controller-edenapi";
import { ShortcutBindings } from "./service";

export const registerShortcutsApi = Effect.gen(function* () {
  (yield* Permissions).registerEventPermission(
    "shortcut/changed",
    "shortcut/read",
  );
  (yield* IpcTransport).registerController(
    createShortcutController(yield* ShortcutBindings),
  );
});
