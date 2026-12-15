import * as v from "valibot";
import { command, defineController } from "../../core/controllers/controller";
import { routedEvent } from "../../core/controllers/events";
import type { Tray } from "./service";

const itemId = v.pipe(v.string(), v.minLength(1), v.maxLength(64));
const label = v.pipe(v.string(), v.minLength(1), v.maxLength(120));
const icon = v.pipe(v.string(), v.minLength(1));
const badge = v.pipe(v.number(), v.integer(), v.minValue(0));

export function createTrayController(tray: Tray) {
  return defineController("tray", {
    commands: {
      /** Show a tray button, or replace the app's button with the same ID. */
      register: command({
        permission: "register",
        input: v.object({ id: itemId, icon, label, badge: v.optional(badge) }),
        handle: (item, caller) => tray.register(item, caller),
      }),
      /** Change the icon, label, or badge of the app's tray button. */
      update: command({
        permission: "register",
        input: v.object({
          id: itemId,
          icon: v.optional(icon),
          label: v.optional(label),
          badge: v.optional(badge),
        }),
        handle: (patch, caller) => tray.update(patch, caller),
      }),
      /** Remove the app's tray button. */
      remove: command({
        permission: "register",
        input: v.object({ id: itemId }),
        handle: ({ id }, caller) => tray.remove(id, caller),
      }),
      /** List all tray buttons for the tray display. */
      list: command({
        permission: "display",
        handle: () => tray.list(),
      }),
      /** Report a tap on a tray button from the tray display. */
      click: command({
        permission: "display",
        input: v.object({ appId: v.string(), id: v.string() }),
        handle: ({ appId, id }) => tray.click(appId, id),
      }),
    },
    events: {
      changed: routedEvent(tray.changed),
      clicked: routedEvent(tray.clicked),
    },
  });
}
