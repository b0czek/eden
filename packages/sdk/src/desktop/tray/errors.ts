import * as Data from "effect/Data";

/** The tray refused a request from an app. */
export class TrayItemRejected extends Data.TaggedError("TrayItemRejected")<{
  reason: "caller" | "not-running" | "limit" | "unknown-item";
  appId?: string;
  itemId?: string;
  message: string;
}> {}

/** A tray icon is not SVG markup, or it is too large. */
export class TrayIconInvalid extends Data.TaggedError("TrayIconInvalid")<{
  appId: string;
  itemId: string;
  message: string;
}> {}

export type TrayItemFailure = TrayItemRejected | TrayIconInvalid;
