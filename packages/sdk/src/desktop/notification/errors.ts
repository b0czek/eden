import * as Data from "effect/Data";

export class NotificationsClosed extends Data.TaggedError(
  "NotificationsClosed",
)<{
  message: string;
}> {}

export class NotificationCallerRejected extends Data.TaggedError(
  "NotificationCallerRejected",
)<{
  operation: "register-display" | "actions" | "dismissals" | "history";
  appId?: string;
  webContentsId?: number;
  message: string;
}> {}

/** A host `onAction` callback threw. */
export class NotificationActionFailed extends Data.TaggedError(
  "NotificationActionFailed",
)<{
  actionId: string;
  message: string;
  cause: unknown;
}> {}
