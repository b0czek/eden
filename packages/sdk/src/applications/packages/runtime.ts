import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { IpcTransport } from "../../core/ipc/transport";
import { createResourceProtocols } from "../../platform/resources/protocols";
import { RuntimeEnvironment } from "../../runtime/environment";
import { AppFrontendProtocols } from "./app-frontends";
import { createPackageController } from "./controller-edenapi";
import { DlcResourceProtocols } from "./dlc-resources";
import { Packages } from "./service";

export const registerPackagesApi = Effect.gen(function* () {
  (yield* IpcTransport).registerController(
    createPackageController(yield* Packages),
  );
});
export const AppFrontendsPortsLive = Layer.effect(
  AppFrontendProtocols,
  Effect.gen(function* () {
    const { platform } = yield* RuntimeEnvironment;
    return createResourceProtocols(platform.resources);
  }),
);
export const DlcResourcesPortsLive = Layer.effect(
  DlcResourceProtocols,
  Effect.gen(function* () {
    const { platform } = yield* RuntimeEnvironment;
    return createResourceProtocols(platform.resources);
  }),
);
