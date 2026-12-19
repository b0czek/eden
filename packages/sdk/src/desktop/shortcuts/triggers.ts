import { isReservedKeyboardKey, normalizeKeyboardKey } from "@edenapp/genesis";
import type { ShortcutTrigger } from "@edenapp/types";
import { ShortcutTriggerInvalid } from "./errors";

/** The source ID of Eden's built-in keyboard source. */
export const KEYBOARD_SOURCE = "keyboard";

/** The longest trigger source and the longest trigger key, in characters. */
export const TRIGGER_PART_LIMIT = 64;

/** One segment of a source ID, in app ID characters. */
const SEGMENT = "[a-z0-9]+(?:[.-][a-z0-9]+)*";

/** Whether text can be one segment of an external source ID. */
export const isSourceSegment = (text: string) =>
  new RegExp(`^${SEGMENT}$`).test(text);

/** `keyboard`, or an external source as `<appId>/<id>`. */
export const SOURCE_ID = new RegExp(
  `^(?:${KEYBOARD_SOURCE}|${SEGMENT}/${SEGMENT})$`,
);

/** The storage and lookup key of a canonical trigger. */
export function triggerId(trigger: ShortcutTrigger): string {
  return `${trigger.source}/${trigger.key}`;
}

/** Keyboard sources have no "/", and external sources have exactly one. */
export function parseTriggerId(id: string): ShortcutTrigger {
  let slash = id.indexOf("/");
  if (id.slice(0, slash) !== KEYBOARD_SOURCE)
    slash = id.indexOf("/", slash + 1);
  return { source: id.slice(0, slash), key: id.slice(slash + 1) };
}

/**
 * Return the canonical trigger. Keyboard keys are normalized and checked
 * against the reserved keys. Keys of other sources are opaque.
 */
export function canonicalTrigger(
  trigger: ShortcutTrigger,
  reserved: ReadonlySet<string>,
): ShortcutTrigger | ShortcutTriggerInvalid {
  const invalid = (reason: "malformed" | "reserved", message: string) =>
    new ShortcutTriggerInvalid({ ...trigger, reason, message });
  if (!SOURCE_ID.test(trigger.source) || !trigger.key.trim()) {
    return invalid("malformed", "A trigger needs a source ID and a key");
  }
  if (trigger.source !== KEYBOARD_SOURCE) return trigger;
  const key = normalizeKeyboardKey(trigger.key);
  if (!key) {
    return invalid("malformed", `"${trigger.key}" is not a keyboard key`);
  }
  if (isReservedKeyboardKey(key, reserved)) {
    return invalid("reserved", `The key "${key}" is reserved`);
  }
  return { source: KEYBOARD_SOURCE, key };
}
