import type {
  NotificationAction,
  NotificationDismissReason,
  NotificationType,
} from "@edenapp/types";
import * as v from "valibot";
import { command, defineController } from "../../core/controllers/controller";
import { routedEvent, targetedEvent } from "../../core/controllers/events";
import type { Notifications } from "./service";

const notificationType: v.GenericSchema<NotificationType> = v.picklist([
  "info",
  "success",
  "warning",
  "danger",
]);
const action: v.GenericSchema<NotificationAction> = v.object({
  id: v.string(),
  label: v.string(),
  dismissOnClick: v.optional(v.boolean()),
});
const dismissReason: v.GenericSchema<NotificationDismissReason> = v.picklist([
  "dismissed",
  "timeout",
  "action",
]);

export function createNotificationController(notifications: Notifications) {
  return defineController("notification", {
    commands: {
      /** Register the notification display provider. */
      "register-display": command({
        permission: "display",
        handle: (_args, caller) =>
          notifications.registerDisplayProvider(caller),
      }),
      /** Push a new notification to subscribers. */
      push: command({
        input: v.object({
          title: v.string(),
          message: v.string(),
          timeout: v.optional(v.number()),
          type: v.optional(notificationType),
          actions: v.optional(v.array(action)),
        }),
        handle: ({ title, message, timeout, type, actions }, caller) =>
          notifications.pushNotification(
            title,
            message,
            timeout,
            type,
            actions,
            undefined,
            caller,
          ),
      }),
      /** Report a notification action click from the toaster. */
      "action-clicked": command({
        permission: "display",
        input: v.object({ notificationId: v.string(), actionId: v.string() }),
        handle: ({ notificationId, actionId }, caller) =>
          notifications.handleActionClicked(notificationId, actionId, caller),
      }),
      /** Report why the toaster took a notification away. */
      dismissed: command({
        permission: "display",
        input: v.object({ notificationId: v.string(), reason: dismissReason }),
        handle: ({ notificationId, reason }, caller) =>
          notifications.handleDismissed(notificationId, reason, caller),
      }),
      /** List dismissed and timed-out notifications, newest first. */
      history: command({
        permission: "display",
        handle: (_args, caller) => notifications.getHistory(caller),
      }),
      /** Remove one notification from the history. */
      "history-remove": command({
        permission: "display",
        input: v.object({ notificationId: v.string() }),
        handle: ({ notificationId }, caller) =>
          notifications.removeHistoryEntry(notificationId, caller),
      }),
      /** Remove all notifications from the history. */
      "history-clear": command({
        permission: "display",
        handle: (_args, caller) => notifications.clearHistory(caller),
      }),
    },
    events: {
      added: targetedEvent(notifications.added),
      removed: targetedEvent(notifications.removed),
      "action-clicked": routedEvent(notifications.actionClicked),
      "history-changed": targetedEvent(notifications.historyChanged),
    },
  });
}
