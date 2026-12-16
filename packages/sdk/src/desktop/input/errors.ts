import * as Data from "effect/Data";

/** Eden refused a source registration or a key report. */
export class InputSourceRejected extends Data.TaggedError(
  "InputSourceRejected",
)<{
  reason:
    | "caller"
    | "source-too-long"
    | "not-running"
    | "duplicate-key"
    | "unknown-source"
    | "unknown-key";
  source?: string;
  message: string;
}> {}
