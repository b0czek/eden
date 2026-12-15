import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { AppAssociations } from "../../applications/app-associations/service";
import { Processes } from "../../applications/processes/service";
import type { TargetedNotification } from "../../core/controllers/events";
import type { Event } from "../../core/events/event";
import { scopedEvent } from "../../core/events/scoped";
import { ExecutionContext } from "../../core/execution/context";
import { Permissions } from "../../core/ipc/permissions";
import { SettingsPanels } from "../../core/settings/panels/service";
import { SessionContext } from "../session/context";
import { Views } from "../views/service";
import {
  SettingsDisplayUnavailable,
  type SettingsPanelOpenError,
  SettingsPanelUnavailable,
} from "./errors";

/** Launch argument that selects a panel when the display app starts. */
const SETTINGS_PANEL_LAUNCH_ARG = "--panel";
const DISPLAY_PERMISSION = "settings/panels";

export interface SettingsDisplay {
  /** Shows the settings display app on a panel, launching it when needed. */
  openPanel: (panelId: string) => Effect.Effect<void, SettingsPanelOpenError>;
  /** A running display app should select this panel. */
  panelRequested: Event<TargetedNotification<{ panelId: string }>>;
}

export const SettingsDisplay = Context.Service<
  "eden/SettingsDisplay",
  SettingsDisplay
>("eden/SettingsDisplay");

export const SettingsDisplayLive = Layer.effect(
  SettingsDisplay,
  Effect.gen(function* () {
    const panels = yield* SettingsPanels;
    const associations = yield* AppAssociations;
    const permissions = yield* Permissions;
    const processes = yield* Processes;
    const views = yield* Views;
    const sessionContext = yield* SessionContext;
    const executionContext = yield* ExecutionContext;
    const panelRequested =
      yield* scopedEvent<TargetedNotification<{ panelId: string }>>();

    function resolveDisplayApp() {
      const matches = associations.resolve("provider:settings", (app) =>
        permissions.hasPermission(app.id, DISPLAY_PERMISSION),
      );
      if (matches.length === 1) return Effect.succeed(matches[0].appId);
      return Effect.fail(
        matches.length === 0
          ? new SettingsDisplayUnavailable({
              reason: "missing",
              message: "No settings display app is installed or permitted",
            })
          : new SettingsDisplayUnavailable({
              reason: "ambiguous",
              appIds: matches.map(({ appId }) => appId),
              message: `Multiple settings display apps are available: ${matches.map(({ appId }) => appId).join(", ")}`,
            }),
      );
    }

    const showPanel = Effect.fn(function* (panelId: string) {
      const appId = yield* resolveDisplayApp();
      if (!processes.getAppInstance(appId)) {
        yield* processes.launchApp(appId, undefined, [
          SETTINGS_PANEL_LAUNCH_ARG,
          panelId,
        ]);
        return;
      }
      const viewIds = views.getViewsByAppId(appId);
      const focusViewId = viewIds.at(-1);
      if (focusViewId !== undefined) {
        yield* views.showView(focusViewId);
        yield* views.focusView(focusViewId);
      }
      panelRequested.emit({ payload: { panelId }, viewIds });
    });

    // The panel opens in the current session with that user's authority.
    const openPanel = Effect.fn(function* (panelId: string) {
      const user = sessionContext.getCurrentUser();
      const available = user ? yield* panels.listPanels() : [];
      if (!user || !available.some((panel) => panel.id === panelId))
        return yield* Effect.fail(
          new SettingsPanelUnavailable({
            panelId,
            message: `Settings panel ${panelId} does not exist or the current session cannot open it`,
          }),
        );
      yield* executionContext.provide(showPanel(panelId), {
        principal: { kind: "user", profile: user },
      });
    });

    return { openPanel, panelRequested };
  }),
);
