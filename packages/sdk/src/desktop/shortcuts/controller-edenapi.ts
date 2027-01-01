import * as Effect from "effect/Effect";
import * as v from "valibot";
import { command, defineController } from "../../core/controllers/controller";
import { routedEvent } from "../../core/controllers/events";
import type { Event } from "../../core/events/event";
import type { InputSources } from "../input/service";
import type { ShortcutCapture } from "./capture";
import type { ShortcutBindings } from "./service";
import { TRIGGER_PART_LIMIT } from "./triggers";

const trigger = v.object({
  source: v.pipe(v.string(), v.minLength(1), v.maxLength(TRIGGER_PART_LIMIT)),
  key: v.pipe(v.string(), v.minLength(1), v.maxLength(TRIGGER_PART_LIMIT)),
});

export function createShortcutController(
  bindings: ShortcutBindings,
  sources: InputSources,
  capture: ShortcutCapture,
  changed: Event<Record<string, never>>,
) {
  return defineController("shortcut", {
    commands: {
      /**
       * List the effective bindings of every action, including broken ones.
       * A binding to an external source that is not online is marked offline.
       */
      list: command({
        permission: "read",
        handle: () =>
          Effect.map(bindings.list(), (entries) =>
            entries.map((entry) => ({
              ...entry,
              bindings: entry.bindings.map((binding) =>
                sources.isOnline(binding.trigger.source)
                  ? binding
                  : { ...binding, offline: true as const },
              ),
            })),
          ),
      }),
      /** List the external input sources and their keys, online or not. */
      sources: command({
        permission: "read",
        handle: () => sources.list(),
      }),
      /**
       * Bind a trigger to an action. If the trigger runs another action,
       * the result is a conflict unless `replace` is true.
       */
      set: command({
        permission: "manage",
        input: v.object({
          trigger,
          actionId: v.pipe(v.string(), v.minLength(1)),
          replace: v.optional(v.boolean()),
        }),
        handle: ({ trigger, actionId, replace }) =>
          bindings.set(trigger, actionId, replace),
      }),
      /** Unbind a trigger, including a manifest default. */
      clear: command({
        permission: "manage",
        input: v.object({ trigger }),
        handle: ({ trigger }) =>
          Effect.map(bindings.clear(trigger), (cleared) => ({ cleared })),
      }),
      /** Remove the machine override of a trigger, so its default applies. */
      reset: command({
        permission: "manage",
        input: v.object({ trigger }),
        handle: ({ trigger }) =>
          Effect.map(bindings.reset(trigger), (reset) => ({ reset })),
      }),
      /**
       * Send the next press of a valid trigger from any source to the caller's
       * view as `shortcut/captured`, instead of running its action. Reserved
       * keys still go to the focused app. The capture ends with a cancelled
       * `shortcut/captured` when the view loses focus, is hidden or closes, or
       * when another capture replaces it.
       */
      capture: command({
        permission: "manage",
        handle: (_, caller) => capture.start(caller),
      }),
      /** Stop the caller's capture. */
      "cancel-capture": command({
        permission: "manage",
        handle: (_, caller) => Effect.succeed(capture.cancel(caller)),
      }),
    },
    events: { changed, captured: routedEvent(capture.captured) },
  });
}
