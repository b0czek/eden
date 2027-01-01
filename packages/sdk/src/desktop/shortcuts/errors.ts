import * as Data from "effect/Data";

/** A trigger is malformed, or its key is reserved. */
export class ShortcutTriggerInvalid extends Data.TaggedError(
  "ShortcutTriggerInvalid",
)<{
  source: string;
  key: string;
  reason: "malformed" | "reserved";
  message: string;
}> {}

/** No installed app declares the action. */
export class ShortcutActionNotFound extends Data.TaggedError(
  "ShortcutActionNotFound",
)<{ actionId: string; message: string }> {}

/** Only a running app can capture a trigger. */
export class ShortcutCaptureRejected extends Data.TaggedError(
  "ShortcutCaptureRejected",
)<{ message: string }> {}
