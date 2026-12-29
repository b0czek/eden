import type * as Effect from "effect/Effect";
import type { RuntimeContexts } from "../../core/execution/runtime-contexts";
import type { Permissions } from "../../core/ipc/permissions";

export type PackagePermissions = Pick<
  Permissions,
  "registerApp" | "unregisterApp"
>;
export type PackageRuntimeContexts = Pick<RuntimeContexts, "get">;

/** Stops the hosts that Eden runs by itself, so that their DLCs can change. */
export interface PackageHostControl {
  /** Whether `suspend` can stop this host now, and start it again. */
  canSuspend(appId: string): boolean;
  /** Stops the host. The result starts it again and reports its own failure. */
  suspend(appId: string): Effect.Effect<Effect.Effect<void>, Error>;
}
