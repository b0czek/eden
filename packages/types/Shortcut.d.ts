/**
 * One key from one input source. The built-in keyboard source is
 * `keyboard`, with keys in the canonical syntax, such as `Ctrl+R`.
 */
export interface ShortcutTrigger {
  source: string;
  key: string;
}

/** Where a binding comes from. */
export type ShortcutOrigin = "default" | "override";

/** A trigger that runs an action now. */
export interface ShortcutBinding {
  trigger: ShortcutTrigger;
  origin: ShortcutOrigin;
  /** True when the trigger's external source is not online. */
  offline?: true;
}

/**
 * Why a manifest default key does not run its action:
 * - `taken`: an app installed earlier, or an earlier action, has the same default.
 * - `overridden`: the machine binds the key to a different action, or unbinds it.
 * - `reserved`: the consumer reserves the key.
 */
export type ShortcutLostDefaultReason = "taken" | "overridden" | "reserved";

export interface ShortcutLostDefault {
  trigger: ShortcutTrigger;
  reason: ShortcutLostDefaultReason;
  /** The action that has the trigger now, if any. */
  boundTo?: string;
}

/** The effective bindings of one action. */
export interface ShortcutActionBindings {
  actionId: string;
  /** True when an override names an action that no installed app declares. */
  broken: boolean;
  bindings: ShortcutBinding[];
  lostDefaults: ShortcutLostDefault[];
}

/** The result of `shortcut/set`. */
export type ShortcutSetResult =
  | { status: "bound"; trigger: ShortcutTrigger }
  /** The trigger runs another action. Set `replace` to move it. */
  | { status: "conflict"; trigger: ShortcutTrigger; actionId: string };

/** Why Eden ended a capture before it took a press. */
export type ShortcutCaptureEndReason =
  | "replaced"
  | "focus-lost"
  | "hidden"
  | "closed";

/** The end of a capture: the press it took, or why it ended without one. */
export type ShortcutCaptureResult =
  | { captureId: string; trigger: ShortcutTrigger }
  | { captureId: string; cancelled: true; reason: ShortcutCaptureEndReason };
