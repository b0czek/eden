import * as Effect from "effect/Effect";
import { IpcTransport } from "../../core/ipc/transport";
import { createInputController } from "./controller-edenapi";
import { InputSources } from "./service";

export const registerInputApi = Effect.gen(function* () {
  (yield* IpcTransport).registerController(
    createInputController(yield* InputSources),
  );
});
