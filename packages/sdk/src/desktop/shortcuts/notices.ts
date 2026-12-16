import type { AppActionDeclaration } from "@edenapp/types";
import * as Effect from "effect/Effect";
import type { I18n } from "../../core/i18n/service";
import { log } from "../../platform/logging/logger";
import type { DeclaredActions } from "../actions/service";
import type { Notifications } from "../notification/service";

type Text = string | Record<string, string>;

/** A failure that Eden sees when it runs an action for the user. */
export type ShortcutNotice =
  | {
      kind:
        | "unavailable"
        | "not-running"
        | "launch-denied"
        | "launch-failed"
        | "no-handler";
      owner: Pick<DeclaredActions, "name">;
      declaration: AppActionDeclaration;
      reason?: string;
    }
  | { kind: "action-gone"; actionId: string };

const resolve = (value: Text, locale: string) =>
  typeof value === "string"
    ? value
    : (value[locale] ?? value.en ?? Object.values(value)[0] ?? "");

function describe(notice: ShortcutNotice, locale: string) {
  if (notice.kind === "action-gone")
    return {
      title: "Shortcut has no action",
      message: `No installed app has the action ${notice.actionId}.`,
    };
  const label = resolve(notice.declaration.label, locale);
  const app = resolve(notice.owner.name, locale);
  switch (notice.kind) {
    case "unavailable":
      return {
        title: `${label} is not available`,
        message: notice.reason ?? `${app} cannot do this now.`,
      };
    case "not-running":
      return { title: `${label} did not run`, message: `Open ${app} first.` };
    case "launch-denied":
      return {
        title: `${label} did not run`,
        message: `You are not allowed to open ${app}.`,
      };
    case "launch-failed":
      return {
        title: `${label} did not run`,
        message: `${app} could not start.`,
      };
    case "no-handler":
      return {
        title: `${label} did not run`,
        message: `${app} is not ready for this action.`,
      };
  }
}

/** Show each notice as a warning toast. Eden does not track the toast. */
export function createShortcutNotices(
  notifications: Notifications,
  i18n: I18n,
  fork: (effect: Effect.Effect<void>) => void,
) {
  return (notice: ShortcutNotice) =>
    fork(
      Effect.gen(function* () {
        const locale = yield* i18n
          .getLocale()
          .pipe(Effect.orElseSucceed(() => "en"));
        const { title, message } = describe(notice, locale);
        yield* notifications.pushNotification(
          title,
          message,
          undefined,
          "warning",
        );
      }).pipe(
        Effect.catch((error) =>
          Effect.sync(() =>
            log.error("Failed to show a shortcut notice:", error),
          ),
        ),
      ),
    );
}
