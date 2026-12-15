import * as Data from "effect/Data";

/** The tray refused a request from an app. */
export class TrayItemRejected extends Data.TaggedError("TrayItemRejected")<{
  reason: "caller" | "not-running" | "limit" | "unknown-item";
  appId?: string;
  itemId?: string;
  message: string;
}> {}

/** A tray icon is not an SVG data URL or a readable SVG file in the app. */
export class TrayIconInvalid extends Data.TaggedError("TrayIconInvalid")<{
  appId: string;
  itemId: string;
  message: string;
  cause?: unknown;
}> {}

export type TrayItemFailure = TrayItemRejected | TrayIconInvalid;
