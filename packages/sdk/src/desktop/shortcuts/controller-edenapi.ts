import * as Effect from "effect/Effect";
import * as v from "valibot";
import { command, defineController } from "../../core/controllers/controller";
import type { ShortcutBindings } from "./service";

const trigger = v.object({
  source: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  key: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
});

export function createShortcutController(bindings: ShortcutBindings) {
  return defineController("shortcut", {
    commands: {
      /** List the effective bindings of every action, including broken ones. */
      list: command({
        permission: "read",
        handle: () => bindings.list(),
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
    },
    events: { changed: bindings.changed },
  });
}
