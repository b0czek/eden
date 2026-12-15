import type {
  Notification,
  NotificationAction,
  NotificationDismissReason,
  NotificationHistoryEntry,
  NotificationType,
} from "@edenapp/types";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import type {
  RoutedNotification,
  TargetedNotification,
} from "../../core/controllers/events";
import type { Event } from "../../core/events/event";
import { scopedEvent } from "../../core/events/scoped";
import { log } from "../../platform/logging/logger";
import { NotificationCallerRejected, NotificationsClosed } from "./errors";
import { NotificationViews } from "./ports";
import type { NotificationActionCallbacks, NotificationCaller } from "./types";

export interface Notifications {
  /** Synchronously throws NotificationsClosed or NotificationCallerRejected. */
  registerDisplayProvider: (caller: NotificationCaller) => { success: boolean };
  pushNotification: (
    title: string,
    message: string,
    timeout?: number,
    type?: NotificationType,
    actions?: NotificationAction[],
    callbacks?: NotificationActionCallbacks,
    caller?: NotificationCaller,
  ) => Effect.Effect<Notification, NotificationsClosed>;
  /** Provider rejections and host callback failures; callback errors remain unchanged. */
  handleActionClicked: (
    notificationId: string,
    actionId: string,
    caller?: NotificationCaller,
  ) => Effect.Effect<{ success: boolean }, Error>;
  /** Takes a notification off the display, such as one whose subject ended. */
  removeNotification: (notificationId: string) => { success: boolean };
  /**
   * Synchronously throws NotificationsClosed or NotificationCallerRejected.
   * A dismissal or a timeout adds the notification to the history.
   */
  handleDismissed: (
    notificationId: string,
    reason: NotificationDismissReason,
    caller?: NotificationCaller,
  ) => { success: boolean };
  /** Newest first. Synchronously throws like handleDismissed. */
  getHistory: (caller?: NotificationCaller) => NotificationHistoryEntry[];
  /** Synchronously throws like handleDismissed. */
  removeHistoryEntry: (
    notificationId: string,
    caller?: NotificationCaller,
  ) => { success: boolean };
  /** Synchronously throws like handleDismissed. */
  clearHistory: (caller?: NotificationCaller) => void;
  /** Forgets the history of a session that ended. */
  endSession: () => void;
  added: Event<TargetedNotification<{ notification: Notification }>>;
  /** Every dismissal or removal; the display provider also hears removals. */
  removed: Event<TargetedNotification<{ id: string }>>;
  actionClicked: Event<
    RoutedNotification<{ notificationId: string; actionId: string }>
  >;
  /** The complete history after any change, for the display provider. */
  historyChanged: Event<
    TargetedNotification<{ entries: NotificationHistoryEntry[] }>
  >;
}

/** The history keeps this many entries and drops the oldest. */
const NOTIFICATION_HISTORY_LIMIT = 50;

export const Notifications = Context.Service<
  "eden/Notifications",
  Notifications
>("eden/Notifications");

interface ActiveNotification {
  notification: Notification;
  sourceViewId?: number;
  callbacks?: NotificationActionCallbacks;
}

export const NotificationsLive = Layer.effect(
  Notifications,
  Effect.gen(function* () {
    const views = yield* NotificationViews;
    const clock = yield* Clock.Clock;
    let idCounter = 0;
    let provider: { appId: string; viewId: number } | undefined;
    let disposed = false;
    const activeNotifications = new Map<string, ActiveNotification>();
    /** Newest first. */
    let history: NotificationHistoryEntry[] = [];
    const added =
      yield* scopedEvent<
        TargetedNotification<{ notification: Notification }>
      >();
    const removed = yield* scopedEvent<TargetedNotification<{ id: string }>>();
    const actionClicked =
      yield* scopedEvent<
        RoutedNotification<{ notificationId: string; actionId: string }>
      >();
    const historyChanged =
      yield* scopedEvent<
        TargetedNotification<{ entries: NotificationHistoryEntry[] }>
      >();
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        disposed = true;
        provider = undefined;
        activeNotifications.clear();
        history = [];
      }),
    );
    const scope = yield* Effect.scope;

    function assertOpen() {
      if (disposed)
        throw new NotificationsClosed({ message: "Notifications disposed" });
    }

    function resolveViewId(webContentsId?: number) {
      const viewId = views.resolve(webContentsId);
      if (webContentsId !== undefined && viewId === undefined)
        log.warn(
          `Notification caller view not found for webContents ${webContentsId}`,
        );
      return viewId;
    }

    function getProvider() {
      return provider && views.isAlive(provider.viewId) ? provider : undefined;
    }

    function providerRejection(
      caller: NotificationCaller,
      action: "actions" | "dismissals" | "history",
    ) {
      if (disposed)
        return new NotificationsClosed({ message: "Notifications disposed" });
      const current = getProvider();
      if (
        !current ||
        !caller.appId ||
        resolveViewId(caller.webContentsId) !== current.viewId
      )
        return new NotificationCallerRejected({
          operation: action,
          ...caller,
          message: `Only the notification display provider can ${action === "history" ? "use the history" : `report ${action}`}`,
        });
    }

    function registerDisplayProvider(caller: NotificationCaller): {
      success: boolean;
    } {
      assertOpen();
      const viewId = resolveViewId(caller.webContentsId);
      if (viewId === undefined || !caller.appId)
        throw new NotificationCallerRejected({
          operation: "register-display",
          ...caller,
          message: "Notification display provider must be a valid view",
        });
      provider = { appId: caller.appId, viewId };
      log.info(`Notification display provider registered: ${caller.appId}`);
      // A new provider shows nothing yet. Notifications from views that
      // closed in the meantime stay with their ended session.
      for (const { notification, sourceViewId } of activeNotifications.values())
        if (sourceViewId === undefined || views.isAlive(sourceViewId))
          added.emit({ payload: { notification }, viewIds: [viewId] });
      if (history.length > 0)
        historyChanged.emit({
          payload: { entries: [...history] },
          viewIds: [viewId],
        });
      return { success: true };
    }

    function pushNotification(
      title: string,
      message: string,
      timeout = 5000,
      type: NotificationType = "info",
      actions?: NotificationAction[],
      callbacks?: NotificationActionCallbacks,
      caller?: NotificationCaller,
    ) {
      return Effect.suspend(() => {
        if (disposed)
          return Effect.fail(
            new NotificationsClosed({ message: "Notifications disposed" }),
          );
        return Effect.sync(() => {
          const createdAt = clock.currentTimeMillisUnsafe();
          const id = `notif-${createdAt}-${++idCounter}`;
          const sourceViewId = resolveViewId(caller?.webContentsId);
          const notification: Notification = {
            id,
            title,
            message,
            timeout: timeout > 0 ? timeout : undefined,
            createdAt,
            type,
            actions,
          };
          activeNotifications.set(id, {
            notification,
            sourceViewId,
            callbacks,
          });
          const current = getProvider();
          if (current)
            added.emit({
              payload: { notification },
              viewIds: [current.viewId],
            });
          log.info(`Notification pushed: "${title}" (${id}, type: ${type})`);
          return notification;
        });
      });
    }

    function handleActionClicked(
      notificationId: string,
      actionId: string,
      caller: NotificationCaller = {},
    ): Effect.Effect<{ success: boolean }, Error> {
      return Effect.gen(function* () {
        const rejection = providerRejection(caller, "actions");
        if (rejection) return yield* Effect.fail(rejection);
        const active = activeNotifications.get(notificationId);
        const callback = active?.callbacks?.[actionId];
        if (callback && active) {
          const work = Effect.uninterruptibleMask((restore) =>
            Effect.gen(function* () {
              yield* restore(
                Effect.suspend(() => callback(active.notification)),
              );
              // Failed callbacks remain retryable; completed callbacks are one-shot.
              delete active.callbacks?.[actionId];
            }),
          );
          // Start now so a dismissal reported after the click cannot overtake it.
          const fiber = yield* Effect.forkIn(work, scope, {
            startImmediately: true,
          });
          yield* Fiber.join(fiber);
        } else {
          actionClicked.emit({
            payload: { notificationId, actionId },
            viewIds:
              active?.sourceViewId === undefined
                ? undefined
                : [active.sourceViewId],
          });
        }
        return { success: true };
      });
    }

    function removeNotification(notificationId: string) {
      const active = activeNotifications.get(notificationId);
      if (!active) return { success: false };
      activeNotifications.delete(notificationId);
      const viewIds = [getProvider()?.viewId, active.sourceViewId].filter(
        (id) => id !== undefined,
      );
      removed.emit({ payload: { id: notificationId }, viewIds });
      return { success: true };
    }

    function handleDismissed(
      notificationId: string,
      reason: NotificationDismissReason,
      caller: NotificationCaller = {},
    ): { success: boolean } {
      const rejection = providerRejection(caller, "dismissals");
      if (rejection) throw rejection;
      const active = activeNotifications.get(notificationId);
      if (!active) return { success: false };
      activeNotifications.delete(notificationId);
      removed.emit({
        payload: { id: notificationId },
        viewIds: active.sourceViewId === undefined ? [] : [active.sourceViewId],
      });
      // The user already acted on the notification, so it needs no history entry.
      if (reason !== "action") {
        const { actions: _actions, ...notification } = active.notification;
        history = [
          { notification, reason, endedAt: clock.currentTimeMillisUnsafe() },
          ...history,
        ].slice(0, NOTIFICATION_HISTORY_LIMIT);
        emitHistoryChanged();
      }
      return { success: true };
    }

    function emitHistoryChanged() {
      const current = getProvider();
      if (current)
        historyChanged.emit({
          payload: { entries: [...history] },
          viewIds: [current.viewId],
        });
    }

    function assertHistoryCaller(caller: NotificationCaller) {
      const rejection = providerRejection(caller, "history");
      if (rejection) throw rejection;
    }

    function getHistory(caller: NotificationCaller = {}) {
      assertHistoryCaller(caller);
      return [...history];
    }

    function removeHistoryEntry(
      notificationId: string,
      caller: NotificationCaller = {},
    ) {
      assertHistoryCaller(caller);
      const remaining = history.filter(
        (entry) => entry.notification.id !== notificationId,
      );
      if (remaining.length === history.length) return { success: false };
      history = remaining;
      emitHistoryChanged();
      return { success: true };
    }

    function clearHistory(caller: NotificationCaller = {}) {
      assertHistoryCaller(caller);
      forgetHistory();
    }

    function forgetHistory() {
      if (history.length === 0) return;
      history = [];
      emitHistoryChanged();
    }

    return {
      registerDisplayProvider,
      pushNotification,
      handleActionClicked,
      removeNotification,
      handleDismissed,
      getHistory,
      removeHistoryEntry,
      clearHistory,
      endSession: forgetHistory,
      added,
      removed,
      actionClicked,
      historyChanged,
    } satisfies Notifications;
  }),
);
