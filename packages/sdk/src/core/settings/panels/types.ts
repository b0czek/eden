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

/** Volume leases that the registration's files hold beyond their actions. */
export interface PanelLeases {
  released: boolean;
  readonly releases: Set<() => void>;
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
  leases: PanelLeases;
}
