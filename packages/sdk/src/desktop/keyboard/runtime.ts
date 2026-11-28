import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Appearance } from "../appearance/service";
import { Views } from "../views/service";
import { createKeyboardAssets } from "./assets";
import { KeyboardAssets, KeyboardTheme, KeyboardViews } from "./ports";
import { createKeyboardViews } from "./views";

export const KeyboardPortsLive = Layer.effectContext(
  Effect.gen(function* () {
    const appearance = yield* Appearance;
    return Context.make(KeyboardAssets, createKeyboardAssets()).pipe(
      Context.add(KeyboardViews, createKeyboardViews(yield* Views)),
      Context.add(KeyboardTheme, {
        stylesheet: appearance.getThemeStylesheet,
        changed: appearance.appearanceChanged,
      }),
    );
  }),
);
