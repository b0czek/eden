import type {
  NotificationType,
  SettingsPanelLocalizedText,
} from "@edenapp/types";
import * as Effect from "effect/Effect";
import * as v from "valibot";
import type { EdenNotificationsApi } from "../../api/control-plane";
import type { SdkContext } from "../../api/sdk-context";
import type { I18n } from "../../core/i18n/service";
import { NotificationActionFailed } from "./errors";
import type { Notifications } from "./service";
import type { NotificationActionCallbacks } from "./types";

const text: v.GenericSchema<SettingsPanelLocalizedText> = v.union([
  v.string(),
  v.pipe(
    v.record(v.string(), v.string()),
    v.check((value) => Object.keys(value).length > 0),
  ),
]);
const notificationType: v.GenericSchema<NotificationType> = v.picklist([
  "info",
  "success",
  "warning",
  "danger",
]);
const pushSchema = v.pipe(
  v.object({
    title: text,
    message: text,
    type: v.optional(notificationType),
    timeout: v.optional(v.number()),
    actions: v.optional(
      v.pipe(
        v.array(
          v.object({ id: v.pipe(v.string(), v.nonEmpty()), label: text }),
        ),
        v.check(
          (actions) =>
            new Set(actions.map(({ id }) => id)).size === actions.length,
          "Notification action IDs must be unique",
        ),
      ),
    ),
    onAction: v.optional(v.function()),
  }),
  v.check(
    ({ actions, onAction }) => !actions?.length || onAction !== undefined,
    "Notification actions require onAction",
  ),
);

function resolve(value: SettingsPanelLocalizedText, locale: string): string {
  if (typeof value === "string") return value;
  return value[locale] || value.en || Object.values(value)[0] || "";
}

export function createNotificationsSdkController({
  notifications,
  i18n,
  sdk,
}: {
  notifications: Notifications;
  i18n: I18n;
  sdk: SdkContext;
}): EdenNotificationsApi {
  return {
    push: (input) =>
      sdk.effect(() => {
        const parsed = v.parse(pushSchema, input);
        const onAction = input.onAction;
        const callbacks: NotificationActionCallbacks | undefined =
          onAction &&
          Object.fromEntries(
            (parsed.actions ?? []).map(({ id }) => [
              id,
              () =>
                Effect.try({
                  try: () => onAction.call(input, id),
                  catch: (cause) =>
                    new NotificationActionFailed({
                      actionId: id,
                      message: `Notification action ${id} failed`,
                      cause,
                    }),
                }),
            ]),
          );
        return Effect.gen(function* () {
          const locale = yield* i18n.getLocale();
          const notification = yield* notifications.pushNotification(
            resolve(parsed.title, locale),
            resolve(parsed.message, locale),
            parsed.timeout ?? 0,
            parsed.type,
            parsed.actions?.map(({ id, label }) => ({
              id,
              label: resolve(label, locale),
            })),
            callbacks,
          );
          return { id: notification.id };
        });
      }),
    remove: (id) =>
      sdk.run(() => {
        notifications.removeNotification(v.parse(v.string(), id));
      }),
  };
}
