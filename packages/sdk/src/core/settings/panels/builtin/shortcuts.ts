import type { SettingsCategory } from "@edenapp/types";
import * as Effect from "effect/Effect";
import type { BuiltinPanelModule } from "./types";

export const shortcutsSettingsCategory = {
  id: "shortcuts",
  name: { en: "Shortcuts", pl: "Skróty" },
  description: {
    en: "Bind keys and panel buttons to app actions.",
    pl: "Przypisz klawisze i przyciski panelu do akcji aplikacji.",
  },
  icon: "command",
  view: "shortcuts" as const,
  grant: "preset/shortcut/manage",
  grantScope: "global",
  settings: [],
} satisfies SettingsCategory;

/**
 * The panel reads and edits bindings through the `shortcut/*` and
 * `action/list` commands, so it follows `shortcut/changed` while it is open.
 */
export const shortcutsPanel: BuiltinPanelModule = {
  kind: "custom",
  category: shortcutsSettingsCategory,
  actions: {},
  createLoader: () => () => Effect.succeed({}),
};
