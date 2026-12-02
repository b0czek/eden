import type {
  FilesystemLocation,
  SettingsPanelActionFileInput,
  UserProfile,
} from "@edenapp/types";
import * as Cause from "effect/Cause";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import type { SettingsPanelFile } from "../../../api/settings";
import { io } from "../../../platform/filesystem/native-io";
import { assertPathWithin } from "../../../platform/filesystem/path-containment";
import type { Filesystem } from "../../../platform/filesystem/service";
import type { VolumeUnavailable } from "../../../platform/filesystem/volumes/errors";
import type { Volumes } from "../../../platform/filesystem/volumes/service";
import type { ExecutionContext } from "../../execution/context";
import { SettingsPanelFileReleased } from "./errors";
import type { PanelFileWork } from "./types";

/** The file sent with an action cannot be used by it. */
export class SettingsPanelFileRejected extends Data.TaggedError(
  "SettingsPanelFileRejected",
)<{ readonly message: string; readonly cause?: unknown }> {}

/** Resolves an action's file as the session user; its work belongs to `work`. */
export type SettingsPanelFileResolver = (
  location: FilesystemLocation,
  input: SettingsPanelActionFileInput,
  user: UserProfile,
  work: PanelFileWork,
) => Effect.Effect<SettingsPanelFile, SettingsPanelFileRejected>;

export function createSettingsPanelFileResolver({
  files,
  volumes,
  execution,
}: {
  files: Pick<Filesystem, "resolvePath" | "accessScope">;
  volumes: Pick<Volumes, "lease">;
  execution: Pick<ExecutionContext, "provide">;
}): SettingsPanelFileResolver {
  return (location, input, user, work) => {
    const reject = (message: string) =>
      Effect.fail(new SettingsPanelFileRejected({ message }));
    // The same permissions apply as for an app that reads this location.
    // Symbolic links are followed, and their target must also be readable.
    const realPath = execution
      .provide(
        Effect.gen(function* () {
          const real = yield* io.realpath(yield* files.resolvePath(location));
          // Check again that the target is inside the part of the volume the
          // user can read, in case a link changed after resolution.
          const scope = yield* Effect.try({
            try: () => files.accessScope(location.volume),
            catch: (cause) =>
              new SettingsPanelFileRejected({
                message: "The volume cannot be read",
                cause,
              }),
          });
          const realScope = yield* io.realpath(yield* files.resolvePath(scope));
          yield* Effect.try({
            try: () => assertPathWithin(realScope, real),
            catch: (cause) =>
              new SettingsPanelFileRejected({
                message: "The file is outside its volume",
                cause,
              }),
          });
          if (!(yield* io.stat(real)).isFile())
            return yield* reject("The location is not a regular file");
          if (!accepts(input, real))
            return yield* reject(
              "The file has an extension the action does not accept",
            );
          return real;
        }),
        { principal: { kind: "user", profile: user } },
      )
      .pipe(
        Effect.mapError((cause) =>
          cause instanceof SettingsPanelFileRejected
            ? cause
            : new SettingsPanelFileRejected({
                message: "The file cannot be resolved",
                cause,
              }),
        ),
      );
    const released = () =>
      new SettingsPanelFileReleased({
        message: "The settings panel registration was released",
      });
    const withPath = <A, E>(use: (realPath: string) => Effect.Effect<A, E>) =>
      Effect.suspend(
        (): Effect.Effect<
          A,
          | E
          | SettingsPanelFileRejected
          | SettingsPanelFileReleased
          | VolumeUnavailable
        > => {
          if (work.released) return Effect.fail(released());
          return Effect.scoped(
            Effect.gen(function* () {
              const access = yield* volumes.lease([location.volume]);
              // `use` runs in a child fiber, so that releasing the
              // registration interrupts only this work. The lease ends after
              // the child has ended.
              const child = yield* Effect.forkScoped(
                access.effect(Effect.flatMap(realPath, use)),
              );
              work.running.add(child);
              // The registration can be released while the lease is acquired.
              if (work.released) child.interruptUnsafe();
              const exit = yield* Fiber.await(child).pipe(
                Effect.ensuring(Effect.sync(() => work.running.delete(child))),
              );
              if (
                Exit.isFailure(exit) &&
                work.released &&
                Cause.hasInterrupts(exit.cause)
              )
                return yield* Effect.fail(released());
              return yield* exit;
            }),
          );
        },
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
