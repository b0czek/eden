import * as Data from "effect/Data";

/** Eden refused an app's request for one of its actions. */
export class ActionRejected extends Data.TaggedError("ActionRejected")<{
  reason: "caller" | "not-running" | "unknown-action";
  appId?: string;
  actionId?: string;
  message: string;
}> {}
