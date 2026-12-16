import { isReservedKeyboardKey, normalizeKeyboardKey } from "@edenapp/genesis";
import type { ShortcutTrigger } from "@edenapp/types";
import { ShortcutTriggerInvalid } from "./errors";

/** The source ID of Eden's built-in keyboard source. */
export const KEYBOARD_SOURCE = "keyboard";

/** Source IDs use app ID characters and never contain "/". */
export const SOURCE_ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

/** The storage and lookup key of a canonical trigger. */
export function triggerId(trigger: ShortcutTrigger): string {
  return `${trigger.source}/${trigger.key}`;
}

export function parseTriggerId(id: string): ShortcutTrigger {
  const slash = id.indexOf("/");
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
