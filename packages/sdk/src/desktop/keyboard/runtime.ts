import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { AppFrontends } from "../../applications/packages/app-frontends";
import { Views } from "../views/service";
import { createKeyboardAssets } from "./assets";
import { KeyboardAssets, KeyboardViews } from "./ports";
import { createKeyboardViews } from "./views";

export const KeyboardPortsLive = Layer.effectContext(
  Effect.gen(function* () {
    return Context.make(
      KeyboardAssets,
      createKeyboardAssets(yield* AppFrontends),
    ).pipe(Context.add(KeyboardViews, createKeyboardViews(yield* Views)));
  }),
);
