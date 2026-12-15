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
import type { SettingsPanelFileReleased } from "../core/settings/panels/errors";
import type { SettingsPanelOpenError } from "../desktop/settings-display/errors";
import type { EdenInputError } from "./control-plane";

export {
  SettingsPanelActionFailure,
  SettingsPanelFileReleased,
} from "../core/settings/panels/errors";
export {
  SettingsDisplayUnavailable,
  SettingsPanelUnavailable,
} from "../desktop/settings-display/errors";

export type SettingsPanelLoader = (
  context: SettingsPanelProviderContext,
) => Effect.Effect<SettingsPanelView, Error>;
/** The file sent with an action that declares `file`. */
export interface SettingsPanelFile {
  readonly location: FilesystemLocation;
  /**
   * Checks the file again and runs `use` with its real path, which is valid
   * only inside `use`. The file's volume stays mounted until the returned
   * Effect ends, also after the action handler returns. Releasing the panel
   * registration interrupts `use`, then ends the lease, and the returned
   * Effect fails with `SettingsPanelFileReleased`.
   */
  withPath<A, E>(
    use: (realPath: string) => Effect.Effect<A, E>,
  ): Effect.Effect<A, E | SettingsPanelFileReleased | Error>;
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
  /**
   * Shows the settings app on a panel and launches it when needed. Fails with
   * `SettingsPanelUnavailable` when the panel does not exist or the current
   * session cannot open it. Available after `eden.whenReady()`.
   */
  openPanel(
    panelId: string,
  ): Effect.Effect<void, EdenInputError | SettingsPanelOpenError>;
}
