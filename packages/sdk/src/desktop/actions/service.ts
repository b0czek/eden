import type { ActionInfo, AppActionDeclaration } from "@edenapp/types";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { PackageCatalog } from "../../applications/packages/catalog";
import type { RoutedNotification } from "../../core/controllers/events";
import type { Event } from "../../core/events/event";
import { listen, scopedEvent } from "../../core/events/scoped";
import {
  type RuntimeContext,
  RuntimeContexts,
} from "../../core/execution/runtime-contexts";
import { ActionRejected } from "./errors";
import { SHELL_OWNER, shellActions, shellOpenTarget } from "./shell";

export interface ActionCaller {
  appId?: string;
  sessionId?: string;
}

/** The handler an app registered for one of its actions. */
export interface ActionHandler {
  readonly scope: { readonly appId: string; readonly sessionId: string };
}

/** An installed app or the shell, with the actions that it declares. */
export interface DeclaredActions {
  id: string;
  name: string | Record<string, string>;
  actions?: readonly AppActionDeclaration[];
}

/** The owner and declaration of one action. */
export interface FoundAction {
  owner: DeclaredActions;
  declaration: AppActionDeclaration;
}

export interface ActionAvailability {
  available: boolean;
  reason?: string;
}

export interface Actions {
  /** Every action declared by an installed app, ordered by app ID, then manifest order. */
  list: () => Effect.Effect<ActionInfo[]>;
  /** Every action owner: installed apps in registration order, then the shell. */
  declared: () => DeclaredActions[];
  /** The owner and declaration of a full action ID. */
  find: (actionId: string) => FoundAction | undefined;
  /** Receive presses of one of the caller's manifest actions. */
  register: (
    id: string,
    caller: ActionCaller,
  ) => Effect.Effect<{ success: true }, ActionRejected>;
  unregister: (
    id: string,
    caller: ActionCaller,
  ) => Effect.Effect<{ success: boolean }, ActionRejected>;
  setAvailability: (
    input: { id: string } & ActionAvailability,
    caller: ActionCaller,
  ) => Effect.Effect<{ success: true }, ActionRejected>;
  /** The handler registered now for a full action ID. */
  handler: (actionId: string) => ActionHandler | undefined;
  availability: (actionId: string) => ActionAvailability;
  /** The handler of a full action ID, once one registers within the wait. */
  awaitHandler: (
    actionId: string,
    wait: Duration.Input,
  ) => Effect.Effect<ActionHandler | undefined>;
  /** Send a press or release to the handler, if it is still registered. */
  send: (
    handler: ActionHandler,
    type: "pressed" | "released",
    actionId: string,
  ) => boolean;
  /** Scoped to the owner. The ID is the manifest action ID. */
  pressed: Event<RoutedNotification<{ id: string }>>;
  released: Event<RoutedNotification<{ id: string }>>;
}

export const Actions = Context.Service<"eden/Actions", Actions>("eden/Actions");

interface Owner {
  context: RuntimeContext;
  sessionId: string;
  handlers: Map<string, ActionHandler>;
  /** Open registrations of each handler. It stays until the last one stops. */
  registrations: Map<string, number>;
  availability: Map<string, ActionAvailability>;
}

function split(actionId: string) {
  const slash = actionId.indexOf("/");
  return slash < 0
    ? undefined
    : { appId: actionId.slice(0, slash), id: actionId.slice(slash + 1) };
}

export const ActionsLive = Layer.effect(
  Actions,
  Effect.gen(function* () {
    const catalog = yield* PackageCatalog;
    const contexts = yield* RuntimeContexts;
    const owners = new Map<string, Owner>();
    const waiters = new Map<string, Set<Deferred.Deferred<ActionHandler>>>();
    const pressed = yield* scopedEvent<RoutedNotification<{ id: string }>>();
    const released = yield* scopedEvent<RoutedNotification<{ id: string }>>();
    yield* Effect.addFinalizer(() => Effect.sync(() => owners.clear()));

    function availability(actionId: string): ActionAvailability {
      const parts = split(actionId);
      const current = parts && owners.get(parts.appId)?.availability;
      return (parts && current?.get(parts.id)) ?? { available: true };
    }

    const declared = (): DeclaredActions[] => [
      ...catalog.allApps(),
      shellActions(catalog),
    ];

    /** A shell action shows the icon of the app that it opens. */
    const actionIcon = (owner: string, action: AppActionDeclaration) => {
      if (owner === SHELL_OWNER) {
        const target = shellOpenTarget(action.id);
        return target === undefined
          ? Effect.succeed(undefined)
          : catalog.getIcon(target);
      }
      return action.icon === undefined
        ? Effect.succeed(undefined)
        : catalog.getImage(owner, action.icon);
    };

    const list = Effect.fn(function* () {
      const owners = declared()
        .filter((owner) => owner.actions?.length)
        .sort((left, right) =>
          left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
        );
      return yield* Effect.forEach(owners, (declaring) =>
        Effect.gen(function* () {
          const owner: ActionInfo["owner"] = {
            appId: declaring.id,
            name: declaring.name,
          };
          const icon = yield* catalog.getIcon(declaring.id);
          if (icon !== undefined) owner.icon = icon;
          return yield* Effect.forEach(declaring.actions ?? [], (action) =>
            Effect.gen(function* () {
              const id = `${declaring.id}/${action.id}`;
              const info: ActionInfo = {
                id,
                owner,
                label: action.label,
                ...availability(id),
              };
              if (action.description !== undefined)
                info.description = action.description;
              const icon = yield* actionIcon(declaring.id, action);
              if (icon !== undefined) info.icon = icon;
              return info;
            }),
          );
        }),
      ).pipe(Effect.map((groups) => groups.flat()));
    });

    function find(actionId: string): FoundAction | undefined {
      const parts = split(actionId);
      if (!parts) return undefined;
      const owner =
        parts.appId === SHELL_OWNER
          ? shellActions(catalog)
          : catalog.getApp(parts.appId);
      const declaration = owner?.actions?.find(
        (action) => action.id === parts.id,
      );
      return owner && declaration ? { owner, declaration } : undefined;
    }

    /** The caller's owner record for one of its declared actions. */
    function owned(caller: ActionCaller, id: string) {
      const { appId, sessionId } = caller;
      if (!appId || !sessionId)
        return Effect.fail(
          new ActionRejected({
            reason: "caller",
            actionId: id,
            message: "Only apps can handle actions",
          }),
        );
      if (!find(`${appId}/${id}`))
        return Effect.fail(
          new ActionRejected({
            reason: "unknown-action",
            appId,
            actionId: id,
            message: `App ${appId} does not declare the action ${id}`,
          }),
        );
      // The context exists from the start of a launch, so a starting app can register.
      const context = contexts.get(appId);
      if (!context)
        return Effect.fail(
          new ActionRejected({
            reason: "not-running",
            appId,
            actionId: id,
            message: `App ${appId} is not running`,
          }),
        );
      let owner = owners.get(appId);
      if (owner?.context !== context) {
        owner = {
          context,
          sessionId,
          handlers: new Map(),
          registrations: new Map(),
          availability: new Map(),
        };
        owners.set(appId, owner);
      }
      return Effect.succeed({ appId, owner });
    }

    const register = (id: string, caller: ActionCaller) =>
      Effect.map(owned(caller, id), ({ appId, owner }) => {
        // A frontend and a backend, or a remounted view, can handle one action.
        owner.registrations.set(id, (owner.registrations.get(id) ?? 0) + 1);
        if (!owner.handlers.has(id)) {
          const handler: ActionHandler = {
            scope: { appId, sessionId: owner.sessionId },
          };
          owner.handlers.set(id, handler);
          const actionId = `${appId}/${id}`;
          for (const waiter of waiters.get(actionId) ?? [])
            Deferred.doneUnsafe(waiter, Effect.succeed(handler));
          waiters.delete(actionId);
        }
        return { success: true as const };
      });

    const unregister = (id: string, caller: ActionCaller) =>
      Effect.map(owned(caller, id), ({ owner }) => {
        const count = owner.registrations.get(id) ?? 0;
        if (count === 0) return { success: false };
        if (count > 1) owner.registrations.set(id, count - 1);
        else {
          owner.registrations.delete(id);
          owner.handlers.delete(id);
        }
        return { success: true };
      });

    const setAvailability = (
      { id, available, reason }: { id: string } & ActionAvailability,
      caller: ActionCaller,
    ) =>
      Effect.map(owned(caller, id), ({ owner }) => {
        if (available) owner.availability.delete(id);
        else
          owner.availability.set(
            id,
            reason === undefined ? { available } : { available, reason },
          );
        return { success: true as const };
      });

    function handler(actionId: string) {
      const parts = split(actionId);
      return parts && owners.get(parts.appId)?.handlers.get(parts.id);
    }

    const awaitHandler = (actionId: string, wait: Duration.Input) =>
      Effect.suspend(() => {
        const current = handler(actionId);
        if (current) return Effect.succeed(current);
        const waiter = Deferred.makeUnsafe<ActionHandler>();
        const pending = waiters.get(actionId) ?? new Set();
        pending.add(waiter);
        waiters.set(actionId, pending);
        return Deferred.await(waiter).pipe(
          Effect.timeoutOption(wait),
          Effect.map(Option.getOrUndefined),
          Effect.ensuring(
            Effect.sync(() => {
              pending.delete(waiter);
              if (pending.size === 0 && waiters.get(actionId) === pending)
                waiters.delete(actionId);
            }),
          ),
        );
      });

    function send(
      target: ActionHandler,
      type: "pressed" | "released",
      actionId: string,
    ) {
      const parts = split(actionId);
      if (!parts || handler(actionId) !== target) return false;
      (type === "pressed" ? pressed : released).emit({
        payload: { id: parts.id },
        scope: target.scope,
      });
      return true;
    }

    // Handlers and availability live as long as the owner's runtime context.
    yield* listen(contexts.unregistered, ({ appId, context }) => {
      if (owners.get(appId)?.context === context) owners.delete(appId);
    });

    return {
      list,
      declared,
      find,
      register,
      unregister,
      setAvailability,
      handler,
      availability,
      awaitHandler,
      send,
      pressed,
      released,
    } satisfies Actions;
  }),
);
