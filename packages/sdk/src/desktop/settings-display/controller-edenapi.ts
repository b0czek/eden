import { defineController } from "../../core/controllers/controller";
import { targetedEvent } from "../../core/controllers/events";
import type { SettingsDisplay } from "./service";

export function createSettingsDisplayController(display: SettingsDisplay) {
  return defineController("settings", {
    commands: {},
    events: {
      /** The host asked the running settings app to show a panel. */
      "panel-requested": targetedEvent(display.panelRequested),
    },
  });
}
