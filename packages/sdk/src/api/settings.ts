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

export type SettingsPanelLoader = (
  context: SettingsPanelProviderContext,
) => Effect.Effect<SettingsPanelView, Error>;
/** The file the operator picked for an action that declares `file`. */
export interface SettingsPanelFile {
  readonly location: FilesystemLocation;
  /**
   * Runs `use` with the file's real path. The file's volume stays mounted
   * until the returned Effect ends, also when it fails or is interrupted.
   * Works only while the action handler runs; the handler's end also
   * releases the volume.
   */
  withPath<A, E>(
    use: (realPath: string) => Effect.Effect<A, E>,
  ): Effect.Effect<A, E | Error>;
}
export interface SettingsPanelActionHandlerInvocation
  extends SettingsPanelActionInvocation {
  /** Present only for an action that declares `file`. */
  file?: SettingsPanelFile;
}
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
