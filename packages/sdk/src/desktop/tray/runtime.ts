import * as Effect from "effect/Effect";
import { Permissions } from "../../core/ipc/permissions";
import { IpcTransport } from "../../core/ipc/transport";
import { createTrayController } from "./controller-edenapi";
import { Tray } from "./service";

export const registerTrayApi = Effect.gen(function* () {
  const permissions = yield* Permissions;
  permissions.registerEventPermission("tray/changed", "tray/display");
  permissions.registerEventPermission("tray/clicked", "tray/register");
  (yield* IpcTransport).registerController(createTrayController(yield* Tray));
});
