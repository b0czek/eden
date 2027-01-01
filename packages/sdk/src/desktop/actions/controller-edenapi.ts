import * as v from "valibot";
import { command, defineController } from "../../core/controllers/controller";
import { routedEvent } from "../../core/controllers/events";
import type { Actions } from "./service";

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(64));

export function createActionController(actions: Actions) {
  return defineController("action", {
    commands: {
      /** List the global actions of all installed apps. */
      list: command({
        permission: "read",
        handle: () => actions.list(),
      }),
      /**
       * Receive presses of one of the app's manifest actions as
       * `action/pressed` and `action/released`.
       */
      register: command({
        input: v.object({ id }),
        handle: ({ id }, caller) => actions.register(id, caller),
      }),
      /** Stop receiving presses of one of the app's actions. */
      unregister: command({
        input: v.object({ id }),
        handle: ({ id }, caller) => actions.unregister(id, caller),
      }),
      /** Tell Eden whether a trigger can run one of the app's actions now. */
      "set-availability": command({
        input: v.object({
          id,
          available: v.boolean(),
          reason: v.optional(v.pipe(v.string(), v.maxLength(200))),
        }),
        handle: (input, caller) => actions.setAvailability(input, caller),
      }),
    },
    events: {
      pressed: routedEvent(actions.pressed),
      released: routedEvent(actions.released),
    },
  });
}
