import type {
  FilesystemLocation,
  SettingsPanelActionFileInput,
  UserProfile,
} from "@edenapp/types";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import type { SettingsPanelFile } from "../../../api/settings";
import type { Filesystem } from "../../../platform/filesystem/service";
import type { Volumes } from "../../../platform/filesystem/volumes/service";
import type { ExecutionContext } from "../../execution/context";
import type { PanelLeases } from "./types";

/** The file sent with an action cannot be used by it. */
export class SettingsPanelFileRejected extends Data.TaggedError(
  "SettingsPanelFileRejected",
)<{ readonly message: string; readonly cause?: unknown }> {}

/** Resolves an action's file as the session user; its leases belong to `leases`. */
export type SettingsPanelFileResolver = (
  location: FilesystemLocation,
  input: SettingsPanelActionFileInput,
  user: UserProfile,
  leases: PanelLeases,
) => Effect.Effect<SettingsPanelFile, SettingsPanelFileRejected>;

export function createSettingsPanelFileResolver({
  files,
  volumes,
  execution,
}: {
  files: Pick<Filesystem, "resolvePath">;
  volumes: Pick<Volumes, "lease">;
  execution: Pick<ExecutionContext, "provide">;
}): SettingsPanelFileResolver {
  return (location, input, user, leases) => {
    // The same permissions apply as for an app that reads this location.
    const realPath = execution
      .provide(files.resolvePath(location), {
        principal: { kind: "user", profile: user },
      })
      .pipe(
        Effect.mapError(
          (cause) =>
            new SettingsPanelFileRejected({
              message: "The file cannot be resolved",
              cause,
            }),
        ),
        Effect.filterOrFail(
          (path) => accepts(input, path),
          () =>
            new SettingsPanelFileRejected({
              message: "The file has an extension the action does not accept",
            }),
        ),
      );
    const withPath = <A, E>(use: (realPath: string) => Effect.Effect<A, E>) =>
      Effect.suspend(
        (): Effect.Effect<A, E | Error> =>
          leases.released
            ? Effect.fail(
                new SettingsPanelFileRejected({
                  message: "The settings panel registration was released",
                }),
              )
            : Effect.scoped(
                Effect.gen(function* () {
                  const access = yield* volumes.lease([location.volume]);
                  // Releasing the registration also ends this lease.
                  leases.releases.add(access.release);
                  yield* Effect.addFinalizer(() =>
                    Effect.sync(() => leases.releases.delete(access.release)),
                  );
                  return yield* access.effect(Effect.flatMap(realPath, use));
                }),
              ),
      );
    return Effect.as(
      realPath,
      Object.freeze({ location: Object.freeze({ ...location }), withPath }),
    );
  };
}

function accepts(input: SettingsPanelActionFileInput, path: string): boolean {
  const name = path.toLowerCase();
  return (
    !input.extensions ||
    input.extensions.some((extension) =>
      name.endsWith(`.${extension.toLowerCase()}`),
    )
  );
}
