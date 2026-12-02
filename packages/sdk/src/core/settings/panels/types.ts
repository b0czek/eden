import type {
  SettingsCategory,
  SettingsPanelCustomSnapshot,
  SettingsPanelDefinition,
  SettingsPanelProviderContext,
  SettingsPanelSummary,
  SettingsPanelValue,
  SettingsPanelView,
} from "@edenapp/types";
import type * as Effect from "effect/Effect";
import type * as Fiber from "effect/Fiber";
import type { SettingsPanelActionHandlerInvocation } from "../../../api/settings";

export type PanelRenderer = "generic" | SettingsPanelCustomSnapshot["renderer"];
export type PanelSource = SettingsPanelSummary["source"];

export type InternalPanelLoad =
  | SettingsPanelView
  | { data?: SettingsPanelValue };
export interface InternalSettingsPanelProvider {
  load(
    context: SettingsPanelProviderContext,
  ): Effect.Effect<InternalPanelLoad, Error>;
  actions?: Record<
    string,
    (
      invocation: SettingsPanelActionHandlerInvocation,
      context: SettingsPanelProviderContext,
    ) => Effect.Effect<void, Error>
  >;
}

/** Work inside `withPath` of the registration's files, which can outlive actions. */
export interface PanelFileWork {
  released: boolean;
  readonly running: Set<{ readonly fiber: Fiber.Fiber<unknown, unknown> }>;
}

export interface SettingsPanelRecord {
  definition: SettingsPanelDefinition;
  provider: InternalSettingsPanelProvider;
  source: PanelSource;
  renderer: PanelRenderer;
  ownerAppId?: string;
  generatedSettings?: SettingsCategory[];
  token: symbol;
  visible: boolean;
  fileWork: PanelFileWork;
}
