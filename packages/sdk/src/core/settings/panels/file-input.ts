import type {
  FilePickerResult,
  FilesystemLocation,
  SettingsPanelActionDefinition,
  SettingsPanelLocalizedText,
  UserProfile,
} from "@edenapp/types";
import * as Data from "effect/Data";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Scope from "effect/Scope";
import type { SettingsPanelFile } from "../../../api/settings";
import type { FilePicker } from "../../../desktop/file-picker/service";
import type { Filesystem } from "../../../platform/filesystem/service";
import type { Volumes } from "../../../platform/filesystem/volumes/service";
import { listen } from "../../events/scoped";
import type {
  CommandCallerContext,
  ExecutionContext,
} from "../../execution/context";
import type { I18n } from "../../i18n/service";

/** The operator picked a file that the action does not accept. */
export class SettingsPanelFileRejected extends Data.TaggedError(
  "SettingsPanelFileRejected",
)<{ readonly message: string }> {}

/** `withPath` was called after the action that picked the file ended. */
export class SettingsPanelFileUnavailable extends Data.TaggedError(
  "SettingsPanelFileUnavailable",
)<{ readonly message: string }> {}

/**
 * Asks the operator for an action's file; `undefined` when they cancel. The
 * file's `withPath` works only while the provided scope stays open.
 */
export type SettingsPanelFileChooser = (
  action: SettingsPanelActionDefinition,
  user: UserProfile,
) => Effect.Effect<SettingsPanelFile | undefined, Error, Scope.Scope>;

/**
 * Opens the file picker as the Settings view that invoked the action. The
 * location comes only from the picker's result for this request, never from
 * the client.
 */
export function createSettingsPanelFileChooser(
  services: {
    picker: Pick<FilePicker, "openPicker" | "closePicker" | "closed">;
    files: Pick<Filesystem, "resolvePath">;
    volumes: Pick<Volumes, "lease">;
    execution: Pick<ExecutionContext, "provide">;
    i18n: Pick<I18n, "getLocale">;
  },
  caller: CommandCallerContext,
): SettingsPanelFileChooser {
  const { picker, files, volumes, execution, i18n } = services;
  const pick = (title: string, extensions: string[] | undefined) =>
    Effect.scoped(
      Effect.gen(function* () {
        const result = yield* Deferred.make<FilePickerResult>();
        let requestId: string | undefined;
        const early: FilePickerResult[] = [];
        yield* listen(picker.closed, ({ payload }) => {
          if (requestId === undefined) early.push(payload);
          else if (payload.requestId === requestId)
            Deferred.doneUnsafe(result, Effect.succeed(payload));
        });
        const opened = yield* picker.openPicker(
          {
            mode: "open",
            selection: "file",
            multiple: false,
            title,
            filters: extensions && [
              {
                name: extensions.map((extension) => `.${extension}`).join(", "),
                extensions,
              },
            ],
          },
          caller,
        );
        requestId = opened.requestId;
        // Ending this scope early, for example on interruption, closes the picker.
        yield* Effect.addFinalizer(() =>
          Effect.ignore(picker.closePicker(opened.requestId, caller)),
        );
        const settled = early.find(
          (payload) => payload.requestId === opened.requestId,
        );
        return settled ?? (yield* Deferred.await(result));
      }),
    );

  return (action, user) =>
    Effect.gen(function* () {
      const locale = yield* Effect.orElseSucceed(i18n.getLocale(), () => "en");
      const extensions = action.file?.extensions;
      const result = yield* pick(
        localize(action.label ?? "", locale),
        extensions,
      );
      const location = result.reason === "select" && result.locations?.[0];
      if (!location) return undefined;
      const name = location.path.toLowerCase();
      if (
        extensions &&
        !extensions.some((extension) =>
          name.endsWith(`.${extension.toLowerCase()}`),
        )
      )
        return yield* Effect.fail(
          new SettingsPanelFileRejected({
            message:
              "The picked file has an extension the action does not accept",
          }),
        );
      return yield* pickedFile({ ...location }, user);
    });

  /** A file whose paths are available only while the current scope is open. */
  function pickedFile(location: FilesystemLocation, user: UserProfile) {
    return Effect.gen(function* () {
      const action = yield* Effect.scope;
      let ended = false;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          ended = true;
        }),
      );
      const principal = { kind: "user" as const, profile: user };
      const resolve = execution.provide(files.resolvePath(location), {
        principal,
      });
      const file: SettingsPanelFile = {
        location: Object.freeze(location),
        withPath: <A, E>(use: (realPath: string) => Effect.Effect<A, E>) =>
          Effect.suspend(
            (): Effect.Effect<A, E | Error> =>
              ended
                ? Effect.fail(
                    new SettingsPanelFileUnavailable({
                      message: "The action that picked this file has ended",
                    }),
                  )
                : Effect.scoped(
                    Effect.gen(function* () {
                      // The lease ends with this call or with the action, whichever is first.
                      const lease = yield* Scope.fork(action);
                      yield* Effect.addFinalizer((exit) =>
                        Scope.close(lease, exit),
                      );
                      const access = yield* Scope.provide(lease)(
                        volumes.lease([location.volume]),
                      );
                      return yield* access.effect(Effect.flatMap(resolve, use));
                    }),
                  ),
          ),
      };
      return Object.freeze(file);
    });
  }
}

function localize(text: SettingsPanelLocalizedText, locale: string): string {
  if (typeof text === "string") return text;
  return text[locale] ?? text.en ?? Object.values(text)[0] ?? "";
}
