import type {
  SettingsPanelActionFailureData,
  SettingsPanelActionInvocation,
  SettingsPanelDefinition,
  SettingsPanelProviderContext,
  SettingsPanelRegistration,
  SettingsPanelRegistrationOptions,
  SettingsPanelView,
} from "@edenapp/types";

import * as Data from "effect/Data";
import type * as Effect from "effect/Effect";

/**
 * A handler failure that Settings shows to the operator. Eden passes its data
 * to the Settings app; it logs any other handler error without its message
 * and shows a generic failure.
 */
export class SettingsPanelActionFailure extends Data.TaggedError(
  "SettingsPanelActionFailure",
)<SettingsPanelActionFailureData> {}

export type SettingsPanelLoader = (
  context: SettingsPanelProviderContext,
) => Effect.Effect<SettingsPanelView, Error>;
export type SettingsPanelActionHandler = (
  invocation: SettingsPanelActionInvocation,
  context: SettingsPanelProviderContext,
) => Effect.Effect<void, SettingsPanelActionFailure | Error>;
export interface SettingsPanelProvider {
  load: SettingsPanelLoader;
  actions?: Record<string, SettingsPanelActionHandler>;
}

/** Trusted main-process registration surface exposed as `eden.settings`. */
export interface EdenSettingsApi {
  registerPanel(
    definition: SettingsPanelDefinition,
    provider: SettingsPanelProvider,
    options?: SettingsPanelRegistrationOptions,
  ): SettingsPanelRegistration;
}
