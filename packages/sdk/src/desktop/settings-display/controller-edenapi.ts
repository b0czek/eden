import type { SettingsOpenPanelResult } from "@edenapp/types";
import * as Effect from "effect/Effect";
import * as v from "valibot";
import { command, defineController } from "../../core/controllers/controller";
import { targetedEvent } from "../../core/controllers/events";
import type { SettingsDisplay } from "./service";

export function createSettingsDisplayController(display: SettingsDisplay) {
  return defineController("settings", {
    commands: {
      /**
       * Show Settings on a panel that the session user can see.
       * Launches Settings or focuses it when it already runs.
       */
      "open-panel": command({
        input: v.object({ panelId: v.pipe(v.string(), v.nonEmpty()) }),
        handle: ({ panelId }) =>
          display.openPanel(panelId).pipe(
            Effect.as<SettingsOpenPanelResult>({ success: true }),
            Effect.catchTag(
              "SettingsPanelUnavailable",
              (error): Effect.Effect<SettingsOpenPanelResult> =>
                Effect.succeed({
                  success: false,
                  error: "panel-unavailable",
                  message: error.message,
                }),
            ),
            Effect.catchTag(
              "SettingsDisplayUnavailable",
              (error): Effect.Effect<SettingsOpenPanelResult> =>
                Effect.succeed({
                  success: false,
                  error: "display-unavailable",
                  message: error.message,
                }),
            ),
          ),
      }),
    },
    events: {
      /** The host asked the running settings app to show a panel. */
      "panel-requested": targetedEvent(display.panelRequested),
    },
  });
}
