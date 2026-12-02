import type {
  FilesystemLocation,
  SettingsPanelActionInvocation,
  SettingsPanelDefinition,
  SettingsPanelProviderContext,
  SettingsPanelRegistration,
  SettingsPanelRegistrationOptions,
  SettingsPanelView,
} from "@edenapp/types";

import type * as Effect from "effect/Effect";

export { SettingsPanelActionFailure } from "../core/settings/panels/errors";

export type SettingsPanelLoader = (
  context: SettingsPanelProviderContext,
) => Effect.Effect<SettingsPanelView, Error>;
/** The file sent with an action that declares `file`. */
export interface SettingsPanelFile {
  readonly location: FilesystemLocation;
  /**
   * Runs `use` with the file's real path. The file's volume stays mounted
   * until the returned Effect ends, also when it fails or is interrupted, or
   * until the panel registration is released, whichever is first. It can
   * outlive the action handler, for example in a job the provider owns.
   */
  withPath<A, E>(
    use: (realPath: string) => Effect.Effect<A, E>,
  ): Effect.Effect<A, E | Error>;
}
export interface SettingsPanelActionHandlerInvocation
  extends Omit<SettingsPanelActionInvocation, "file"> {
  /** Present only for an action that declares `file`. */
  file?: SettingsPanelFile;
}
/** Fail with `SettingsPanelActionFailure` to tell the operator why. */
export type SettingsPanelActionHandler = (
  invocation: SettingsPanelActionHandlerInvocation,
  context: SettingsPanelProviderContext,
) => Effect.Effect<void, Error>;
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
