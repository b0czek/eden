import type {
  FilePickerResult,
  FilesystemLocation,
  SettingsPanelActionFileInput,
  UserProfile,
} from "@edenapp/types";
import * as Data from "effect/Data";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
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

/** Asks the operator for an action's file; `undefined` when they cancel. */
export type SettingsPanelFileChooser = (
  input: SettingsPanelActionFileInput,
  user: UserProfile,
) => Effect.Effect<SettingsPanelFile | undefined, Error>;

/**
 * Opens the file picker as the Settings view that invoked the action. The
 * location comes only from the picker's result for this request, never from
 * the client.
 */
export function createSettingsPanelFileChooser(
  services: {
    picker: Pick<FilePicker, "openPicker" | "closePicker" | "closed">;
    files: Pick<Filesystem, "resolvePath">;
    volumes: Pick<Volumes, "withVolumes">;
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

  return (input, user) =>
    Effect.gen(function* () {
      const locale = yield* Effect.orElseSucceed(i18n.getLocale(), () => "en");
      const result = yield* pick(
        localize(input.title, locale),
        input.extensions,
      );
      const location = result.reason === "select" && result.locations?.[0];
      if (!location) return undefined;
      const name = location.path.toLowerCase();
      if (
        input.extensions &&
        !input.extensions.some((extension) =>
          name.endsWith(`.${extension.toLowerCase()}`),
        )
      )
        return yield* Effect.fail(
          new SettingsPanelFileRejected({
            message:
              "The picked file has an extension the action does not accept",
          }),
        );
      return pickedFile({ ...location }, user);
    });

  function pickedFile(
    location: FilesystemLocation,
    user: UserProfile,
  ): SettingsPanelFile {
    const principal = { kind: "user" as const, profile: user };
    return Object.freeze({
      location: Object.freeze(location),
      withPath: <A, E>(use: (realPath: string) => Effect.Effect<A, E>) =>
        volumes.withVolumes(
          [location.volume],
          Effect.flatMap(
            execution.provide(files.resolvePath(location), { principal }),
            use,
          ),
        ),
    });
  }
}

function localize(
  text: SettingsPanelActionFileInput["title"],
  locale: string,
): string {
  if (typeof text === "string") return text;
  return text[locale] ?? text.en ?? Object.values(text)[0] ?? "";
}
