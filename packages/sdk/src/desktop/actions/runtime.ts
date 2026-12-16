import * as Effect from "effect/Effect";
import { IpcTransport } from "../../core/ipc/transport";
import { createActionController } from "./controller-edenapi";
import { Actions } from "./service";

export const registerActionsApi = Effect.gen(function* () {
  (yield* IpcTransport).registerController(
    createActionController(yield* Actions),
  );
});
