import type { UserProfile } from "@edenapp/types";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Layer from "effect/Layer";
import { Processes } from "../../applications/processes/service";
import { ExecutionContext } from "../../core/execution/context";
import { RuntimeContexts } from "../../core/execution/runtime-contexts";
import { I18n } from "../../core/i18n/service";
import { log } from "../../platform/logging/logger";
import {
  type ActionHandler,
  Actions,
  type FoundAction,
} from "../actions/service";
import { SHELL_OWNER, shellOpenTarget } from "../actions/shell";
import { Notifications } from "../notification/service";
import { SessionContext } from "../session/context";
import { createShortcutNotices } from "./notices";
import type { ShortcutSignal } from "./resolver";

/** How long a launched app has to register the handler of the pressed action. */
export const ACTION_LAUNCH_WAIT = Duration.seconds(10);

/**
 * Delivers resolver signals to the apps that own the actions. Input sources
 * pass every signal list that the resolver returns, in order. Eden sends the
 * owner `action/pressed` and `action/released` and never learns the outcome.
 */
export interface ShortcutDispatcher {
  dispatch: (signals: readonly ShortcutSignal[]) => void;
}

export const ShortcutDispatcher = Context.Service<
  "eden/ShortcutDispatcher",
  ShortcutDispatcher
>("eden/ShortcutDispatcher");

/** A press from one trigger. Its release goes where the press went. */
interface Press {
  handler?: ActionHandler;
  released: boolean;
}

const pressKey = ({ trigger, actionId }: ShortcutSignal) =>
  `${trigger.source}\u0000${trigger.key}\u0000${actionId}`;

export const ShortcutDispatcherLive = Layer.effect(
  ShortcutDispatcher,
  Effect.gen(function* () {
    const actions = yield* Actions;
    const processes = yield* Processes;
    const contexts = yield* RuntimeContexts;
    const session = yield* SessionContext;
    const execution = yield* ExecutionContext;
    const fork = yield* FiberSet.makeRuntime<never, void, never>();
    const notify = createShortcutNotices(
      yield* Notifications,
      yield* I18n,
      fork,
    );
    const held = new Map<string, Press>();
    /** Apps this dispatcher is starting, with the count of waiting presses. */
    const launching = new Map<string, number>();

    function release(signal: ShortcutSignal) {
      const key = pressKey(signal);
      const press = held.get(key);
      if (!press) return;
      held.delete(key);
      if (press.handler)
        actions.send(press.handler, "released", signal.actionId);
      // A waiting press gets its release right after delivery.
      else press.released = true;
    }

    function deliver(
      signal: ShortcutSignal,
      press: Press,
      handler: ActionHandler,
    ) {
      const { actionId } = signal;
      const found = actions.find(actionId);
      const { available, reason } = actions.availability(actionId);
      if (!available) {
        if (found) notify({ kind: "unavailable", ...found, reason });
        return false;
      }
      if (!actions.send(handler, "pressed", actionId)) return false;
      if (press.released) actions.send(handler, "released", actionId);
      else press.handler = handler;
      return true;
    }

    /** Run an effect for the session user, with that user's grants. */
    const asUser = <A, E>(effect: Effect.Effect<A, E>, user: UserProfile) =>
      execution.provide(effect, {
        sessionId: session.getSessionId(),
        principal: { kind: "user", profile: user },
      });

    /** Tell the user that a launch was refused or failed. */
    const launchFailed =
      (found: FoundAction, appId: string, actionId: string) =>
      (error: { _tag: string; reason?: string }) =>
        Effect.sync(() => {
          if (
            error._tag === "ProcessLaunchRejected" &&
            error.reason === "forbidden"
          )
            notify({ kind: "launch-denied", ...found });
          else {
            notify({ kind: "launch-failed", ...found });
            log.error(`Failed to start ${appId} for ${actionId}:`, error);
          }
        });

    /** A shell action opens an app, or focuses it when it runs. */
    function runShellAction(
      found: FoundAction,
      actionId: string,
      user: UserProfile,
    ) {
      const appId = shellOpenTarget(found.declaration.id);
      if (appId === undefined) return;
      // A refusal names the app, which is also the action label.
      const refused = {
        owner: { id: appId, name: found.declaration.label },
        declaration: found.declaration,
      };
      fork(
        asUser(processes.launchOrFocus(appId), user).pipe(
          Effect.asVoid,
          Effect.catch(launchFailed(refused, appId, actionId)),
        ),
      );
    }

    /** Start the owner when needed and deliver after its handler registers. */
    const deliverLater = Effect.fn(function* (
      signal: ShortcutSignal,
      press: Press,
      user: UserProfile,
    ) {
      const found = actions.find(signal.actionId);
      if (!found)
        return notify({ kind: "action-gone", actionId: signal.actionId });
      const appId = found.owner.id;
      if (!contexts.get(appId)) {
        const started = yield* asUser(
          processes.ensureAppRunning(appId),
          user,
        ).pipe(
          Effect.as(true),
          Effect.catch((error) =>
            Effect.as(
              launchFailed(found, appId, signal.actionId)(error),
              false,
            ),
          ),
        );
        if (!started) return;
      }
      const handler = yield* actions.awaitHandler(
        signal.actionId,
        ACTION_LAUNCH_WAIT,
      );
      if (!handler) return notify({ kind: "no-handler", ...found });
      deliver(signal, press, handler);
    });

    function press(signal: ShortcutSignal) {
      const { actionId } = signal;
      const user = session.getCurrentUser();
      if (!user) {
        log.info(`Dropped ${actionId}: no user session`);
        return;
      }
      const found = actions.find(actionId);
      if (!found) return notify({ kind: "action-gone", actionId });
      if (found.owner.id === SHELL_OWNER)
        return runShellAction(found, actionId, user);
      const key = pressKey(signal);
      const press: Press = { released: false };
      const handler = actions.handler(actionId);
      if (handler) {
        if (deliver(signal, press, handler)) held.set(key, press);
        return;
      }
      const appId = found.owner.id;
      const running = contexts.get(appId) !== undefined;
      if (running && !launching.has(appId))
        return notify({ kind: "no-handler", ...found });
      if (!running && (found.declaration.whenStopped ?? "fail") === "fail")
        return notify({ kind: "not-running", ...found });

      held.set(key, press);
      launching.set(appId, (launching.get(appId) ?? 0) + 1);
      fork(
        deliverLater(signal, press, user).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              if (held.get(key) === press && !press.handler) held.delete(key);
              const count = (launching.get(appId) ?? 1) - 1;
              if (count > 0) launching.set(appId, count);
              else launching.delete(appId);
            }),
          ),
        ),
      );
    }

    function dispatch(signals: readonly ShortcutSignal[]) {
      for (const signal of signals) {
        if (signal.type === "pressed") press(signal);
        else release(signal);
      }
    }

    return { dispatch } satisfies ShortcutDispatcher;
  }),
);
