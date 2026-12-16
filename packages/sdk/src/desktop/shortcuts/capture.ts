import type { ShortcutTrigger } from "@edenapp/types";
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
import { ShortcutCaptureRejected } from "./errors";
import { ShortcutBindings } from "./service";

export interface ShortcutCaptureCaller {
  appId?: string;
  sessionId?: string;
}

/**
 * Press-to-bind capture. While an app captures, the next press of a valid
 * trigger from any source goes to that app instead of to its action.
 */
export interface ShortcutCapture {
  /** Capture the next press for the caller. A new capture replaces the old one. */
  start: (
    caller: ShortcutCaptureCaller,
  ) => Effect.Effect<{ success: true }, ShortcutCaptureRejected>;
  /** Stop the caller's capture. Returns false when it had none. */
  cancel: (caller: ShortcutCaptureCaller) => { cancelled: boolean };
  /**
   * Give a press to the capture. Returns true when the capture took it, so
   * the press runs no action. A reserved or malformed key is not taken.
   */
  offer: (trigger: ShortcutTrigger) => boolean;
  /** Scoped to the capturing app. */
  captured: Event<RoutedNotification<{ trigger: ShortcutTrigger }>>;
}

export const ShortcutCapture = Context.Service<
  "eden/ShortcutCapture",
  ShortcutCapture
>("eden/ShortcutCapture");

interface Capturer {
  appId: string;
  sessionId: string;
  context: RuntimeContext;
}

export const ShortcutCaptureLive = Layer.effect(
  ShortcutCapture,
  Effect.gen(function* () {
    const contexts = yield* RuntimeContexts;
    const bindings = yield* ShortcutBindings;
    const captured =
      yield* scopedEvent<RoutedNotification<{ trigger: ShortcutTrigger }>>();
    let current: Capturer | undefined;

    const start = ({ appId, sessionId }: ShortcutCaptureCaller) =>
      Effect.suspend(() => {
        const context = appId ? contexts.get(appId) : undefined;
        if (!appId || !sessionId || !context)
          return Effect.fail(
            new ShortcutCaptureRejected({
              message: "Only a running app can capture a trigger",
            }),
          );
        current = { appId, sessionId, context };
        return Effect.succeed({ success: true as const });
      });

    function cancel({ appId }: ShortcutCaptureCaller) {
      if (!current || current.appId !== appId) return { cancelled: false };
      current = undefined;
      return { cancelled: true };
    }

    function offer(input: ShortcutTrigger) {
      if (!current) return false;
      const trigger = bindings.canonical(input);
      if (!trigger) return false;
      const { appId, sessionId } = current;
      current = undefined;
      captured.emit({ payload: { trigger }, scope: { appId, sessionId } });
      return true;
    }

    // A capture lives as long as the runtime context of its app.
    yield* listen(contexts.unregistered, ({ context }) => {
      if (current?.context === context) current = undefined;
    });

    return { start, cancel, offer, captured } satisfies ShortcutCapture;
  }),
);
