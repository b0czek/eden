import type { NotificationType, TrayItem } from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { RoutedNotification } from "../../core/controllers/events";
import type { Event } from "../../core/events/event";
import { listen, scopedEvent } from "../../core/events/scoped";
import {
  type RuntimeContext,
  RuntimeContexts,
} from "../../core/execution/runtime-contexts";
import { type TrayItemFailure, TrayItemRejected } from "./errors";
import { trayIconDataUrl } from "./icons";

/** The most tray items that all apps together can show. */
export const TRAY_ITEM_LIMIT = 6;

export interface TrayCaller {
  appId?: string;
  sessionId?: string;
}

export interface TrayItemInput {
  id: string;
  icon: string;
  label: string;
  badge?: number;
  badgeTone?: NotificationType;
}

export interface TrayItemPatch {
  id: string;
  icon?: string;
  label?: string;
  badge?: number;
  badgeTone?: NotificationType;
}

export interface Tray {
  /** Add an item, or replace the caller's item with the same ID. */
  register: (
    item: TrayItemInput,
    caller: TrayCaller,
  ) => Effect.Effect<{ success: true }, TrayItemFailure>;
  update: (
    patch: TrayItemPatch,
    caller: TrayCaller,
  ) => Effect.Effect<{ success: true }, TrayItemFailure>;
  remove: (
    id: string,
    caller: TrayCaller,
  ) => Effect.Effect<{ success: boolean }, TrayItemRejected>;
  /** Items ordered by app ID, then by each app's registration order. */
  list: () => TrayItem[];
  /** Tell the owning app that the user tapped its item. */
  click: (appId: string, id: string) => { success: boolean };
  /** The complete item list after any change. */
  changed: Event<RoutedNotification<{ items: TrayItem[] }>>;
  /** Scoped to the owning app. */
  clicked: Event<RoutedNotification<{ id: string }>>;
}

export const Tray = Context.Service<"eden/Tray", Tray>("eden/Tray");

interface Owner {
  context: RuntimeContext;
  sessionId: string;
  items: Map<string, TrayItem>;
}

export const TrayLive = Layer.effect(
  Tray,
  Effect.gen(function* () {
    const contexts = yield* RuntimeContexts;
    // Map order is registration order; replacing an ID keeps its position.
    const owners = new Map<string, Owner>();
    const changed =
      yield* scopedEvent<RoutedNotification<{ items: TrayItem[] }>>();
    const clicked = yield* scopedEvent<RoutedNotification<{ id: string }>>();
    yield* Effect.addFinalizer(() => Effect.sync(() => owners.clear()));

    function list(): TrayItem[] {
      return [...owners.keys()]
        .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
        .flatMap((appId) =>
          [...(owners.get(appId)?.items.values() ?? [])].map((item) => ({
            ...item,
          })),
        );
    }

    function publish() {
      changed.emit({ payload: { items: list() } });
    }

    function count() {
      let total = 0;
      for (const owner of owners.values()) total += owner.items.size;
      return total;
    }

    function removeApp(appId: string) {
      if (owners.delete(appId)) publish();
    }

    /** The caller's app, which must be running. */
    function running(caller: TrayCaller, itemId?: string) {
      const { appId, sessionId } = caller;
      if (!appId || !sessionId)
        return Effect.fail(
          new TrayItemRejected({
            reason: "caller",
            itemId,
            message: "Only apps can use tray items",
          }),
        );
      // The context exists from the start of a launch, so a starting app can register.
      const context = contexts.get(appId);
      if (!context)
        return Effect.fail(
          new TrayItemRejected({
            reason: "not-running",
            appId,
            itemId,
            message: `App ${appId} is not running`,
          }),
        );
      return Effect.succeed({ appId, sessionId, context });
    }

    function owner(appId: string, context: RuntimeContext, sessionId: string) {
      const current = owners.get(appId);
      if (current?.context === context) return current;
      const created: Owner = { context, sessionId, items: new Map() };
      owners.set(appId, created);
      return created;
    }

    function unknownItem(appId: string, id: string) {
      return new TrayItemRejected({
        reason: "unknown-item",
        appId,
        itemId: id,
        message: `Tray item ${id} is not registered`,
      });
    }

    function iconOf(appId: string, id: string, icon: string) {
      const result = trayIconDataUrl(appId, id, icon);
      return typeof result === "string"
        ? Effect.succeed(result)
        : Effect.fail(result);
    }

    const register = (item: TrayItemInput, caller: TrayCaller) =>
      Effect.gen(function* () {
        const { appId, sessionId, context } = yield* running(caller, item.id);
        const icon = yield* iconOf(appId, item.id, item.icon);
        const current = owners.get(appId);
        const replaces =
          current?.context === context && current.items.has(item.id);
        if (!replaces && count() >= TRAY_ITEM_LIMIT)
          return yield* Effect.fail(
            new TrayItemRejected({
              reason: "limit",
              appId,
              itemId: item.id,
              message: `The tray already shows ${TRAY_ITEM_LIMIT} items`,
            }),
          );
        owner(appId, context, sessionId).items.set(item.id, {
          appId,
          id: item.id,
          icon,
          label: item.label,
          badge: item.badge ?? 0,
          badgeTone: item.badgeTone ?? "info",
        });
        publish();
        return { success: true as const };
      });

    const update = (patch: TrayItemPatch, caller: TrayCaller) =>
      Effect.gen(function* () {
        const { appId } = yield* running(caller, patch.id);
        const items = owners.get(appId)?.items;
        const item = items?.get(patch.id);
        if (!items || !item)
          return yield* Effect.fail(unknownItem(appId, patch.id));
        const icon =
          patch.icon === undefined
            ? item.icon
            : yield* iconOf(appId, patch.id, patch.icon);
        items.set(patch.id, {
          ...item,
          icon,
          label: patch.label ?? item.label,
          badge: patch.badge ?? item.badge,
          badgeTone: patch.badgeTone ?? item.badgeTone,
        });
        publish();
        return { success: true as const };
      });

    const remove = (id: string, caller: TrayCaller) =>
      Effect.gen(function* () {
        const { appId } = yield* running(caller, id);
        const current = owners.get(appId);
        if (!current?.items.delete(id)) return { success: false };
        if (current.items.size === 0) owners.delete(appId);
        publish();
        return { success: true };
      });

    function click(appId: string, id: string) {
      const current = owners.get(appId);
      if (!current?.items.has(id)) return { success: false };
      clicked.emit({
        payload: { id },
        scope: { appId, sessionId: current.sessionId },
      });
      return { success: true };
    }

    // Items live as long as the app's runtime context: from the start of its
    // launch until it stops, exits, or fails to start.
    yield* listen(contexts.unregistered, ({ appId, context }) => {
      if (owners.get(appId)?.context === context) removeApp(appId);
    });

    return {
      register,
      update,
      remove,
      list,
      click,
      changed,
      clicked,
    } satisfies Tray;
  }),
);
