import * as Effect from "effect/Effect";
import { listen, scopedEvent } from "../../core/events/scoped";
import { Permissions } from "../../core/ipc/permissions";
import { IpcTransport } from "../../core/ipc/transport";
import { InputSources } from "../input/service";
import { ShortcutCapture } from "./capture";
import { createShortcutController } from "./controller-edenapi";
import { ShortcutBindings } from "./service";

export const registerShortcutsApi = Effect.gen(function* () {
  const permissions = yield* Permissions;
  permissions.registerEventPermission("shortcut/changed", "shortcut/read");
  permissions.registerEventPermission("shortcut/captured", "shortcut/manage");
  const bindings = yield* ShortcutBindings;
  const sources = yield* InputSources;
  // The list and the sources change with bindings and with source state.
  const changed = yield* scopedEvent<Record<string, never>>();
  yield* listen(bindings.changed, () => changed.emit({}));
  yield* listen(sources.changed, () => changed.emit({}));
  (yield* IpcTransport).registerController(
    createShortcutController(
      bindings,
      sources,
      yield* ShortcutCapture,
      changed,
    ),
  );
});
