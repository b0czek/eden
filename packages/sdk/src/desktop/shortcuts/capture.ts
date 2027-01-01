import type {
  ShortcutCaptureEndReason,
  ShortcutCaptureResult,
  ShortcutTrigger,
} from "@edenapp/types";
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
import { Views } from "../views/service";
import { ShortcutCaptureRejected } from "./errors";
import { ShortcutBindings } from "./service";

export interface ShortcutCaptureCaller {
  appId?: string;
  sessionId?: string;
  webContentsId?: number;
}

/**
 * Press-to-bind capture. While an app view captures, the next press of a
 * valid trigger from any source goes to that app instead of to its action.
 * A capture holds only while its view is shown and has keyboard focus.
 */
export interface ShortcutCapture {
  /** Capture the next press for the caller's view. A new capture replaces the old one. */
  start: (
    caller: ShortcutCaptureCaller,
  ) => Effect.Effect<{ captureId: string }, ShortcutCaptureRejected>;
  /** Stop the caller's capture. Returns false when it had none. */
  cancel: (caller: ShortcutCaptureCaller) => { cancelled: boolean };
  /**
   * Give a press to the capture. Returns true when the capture took it, so
   * the press runs no action. A reserved or malformed key is not taken.
   */
  offer: (trigger: ShortcutTrigger) => boolean;
  /** Scoped to the capturing app: the captured press, or why the capture ended. */
  captured: Event<RoutedNotification<ShortcutCaptureResult>>;
}

export const ShortcutCapture = Context.Service<
  "eden/ShortcutCapture",
  ShortcutCapture
>("eden/ShortcutCapture");

interface Capturer {
  id: string;
  appId: string;
  sessionId: string;
  context: RuntimeContext;
  viewId: number;
  /** Stops watching the view's focus. */
  unwatch: () => void;
}

export const ShortcutCaptureLive = Layer.effect(
  ShortcutCapture,
  Effect.gen(function* () {
    const contexts = yield* RuntimeContexts;
    const bindings = yield* ShortcutBindings;
    const views = yield* Views;
    const captured =
      yield* scopedEvent<RoutedNotification<ShortcutCaptureResult>>();
    let current: Capturer | undefined;
    let next = 0;

    /** End the current capture. With a reason, tell its app why. */
    function end(reason?: ShortcutCaptureEndReason) {
      const ending = current;
      if (!ending) return;
      current = undefined;
      ending.unwatch();
      if (reason)
        captured.emit({
          payload: { captureId: ending.id, cancelled: true, reason },
          scope: { appId: ending.appId, sessionId: ending.sessionId },
        });
    }

    const start = ({
      appId,
      sessionId,
      webContentsId,
    }: ShortcutCaptureCaller) =>
      Effect.suspend(() => {
        const context = appId ? contexts.get(appId) : undefined;
        const viewId =
          webContentsId === undefined
            ? undefined
            : views.getViewIdByWebContentsId(webContentsId);
        const view = viewId === undefined ? undefined : views.getView(viewId);
        if (!appId || !sessionId || !context || viewId === undefined || !view)
          return Effect.fail(
            new ShortcutCaptureRejected({
              message: "Only a view of a running app can capture a trigger",
            }),
          );
        end("replaced");
        const onBlur = () => {
          if (current?.viewId === viewId) end("focus-lost");
        };
        view.webContents.on("blur", onBlur);
        current = {
          id: `capture-${++next}`,
          appId,
          sessionId,
          context,
          viewId,
          unwatch: () => view.webContents.removeListener("blur", onBlur),
        };
        return Effect.succeed({ captureId: current.id });
      });

    function cancel({ appId }: ShortcutCaptureCaller) {
      if (!current || current.appId !== appId) return { cancelled: false };
      end();
      return { cancelled: true };
    }

    function offer(input: ShortcutTrigger) {
      if (!current) return false;
      // A hidden capturer must not take a press that was meant for an action.
      if (views.getViewInfo(current.viewId)?.visible !== true) {
        end("hidden");
        return false;
      }
      const trigger = bindings.canonical(input);
      if (!trigger) return false;
      const { id, appId, sessionId } = current;
      end();
      captured.emit({
        payload: { captureId: id, trigger },
        scope: { appId, sessionId },
      });
      return true;
    }

    yield* listen(views.viewRemoved, ({ viewId }) => {
      if (current?.viewId === viewId) end("closed");
    });
    // A capture lives as long as the runtime context of its app.
    yield* listen(contexts.unregistered, ({ context }) => {
      if (current?.context === context) end();
    });
    yield* Effect.addFinalizer(() => Effect.sync(() => end()));

    return { start, cancel, offer, captured } satisfies ShortcutCapture;
  }),
);
