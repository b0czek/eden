import { command, defineController } from "../../core/controllers/controller";
import type { Actions } from "./service";

export function createActionController(actions: Actions) {
  return defineController("action", {
    commands: {
      /** List the global actions of all installed apps. */
      list: command({
        permission: "read",
        handle: () => actions.list(),
      }),
    },
  });
}
