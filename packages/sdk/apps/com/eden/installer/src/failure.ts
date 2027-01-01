/** The failures that the installer can explain in plain words. */
export type FailureReason =
  | "not-restored"
  | "file-missing"
  | "newer-format"
  | "damaged"
  | "disk-full"
  | "app-running"
  | "id-taken"
  | "changed"
  | "denied"
  | "unknown";

/** The first match wins: a failed rollback also quotes the first failure. */
const REASONS: [RegExp, FailureReason][] = [
  [/Rollback failed/, "not-restored"],
  [/ENOSPC/, "disk-full"],
  // The system lacks a tool; nothing is wrong with the file.
  [/zstd executable not found/, "unknown"],
  [/EACCES|EPERM/, "denied"],
  [/ file changed /, "changed"],
  [/ENOENT|ENODEV|EIO|[Vv]olume/, "file-missing"],
  [/Unsupported \.edenite archive version/, "newer-format"],
  [/must be stopped/, "app-running"],
  [/^Package ID /, "id-taken"],
  [
    /Failed to read archive|Invalid|Extraction failed|Failed to \w+ package archive/,
    "damaged",
  ],
];

/** Eden reports package failures as English messages; this names the known. */
export function failureReason(message: string): FailureReason {
  return REASONS.find(([pattern]) => pattern.test(message))?.[1] ?? "unknown";
}
