import * as Effect from "effect/Effect";
import { Permissions } from "../../core/ipc/permissions";
import { IpcTransport } from "../../core/ipc/transport";
import { createSettingsDisplayController } from "./controller-edenapi";
import { SettingsDisplay } from "./service";

export const registerSettingsDisplayApi = Effect.gen(function* () {
  (yield* Permissions).registerEventPermission(
    "settings/panel-requested",
    "settings/panels",
  );
  (yield* IpcTransport).registerController(
    createSettingsDisplayController(yield* SettingsDisplay),
  );
});
