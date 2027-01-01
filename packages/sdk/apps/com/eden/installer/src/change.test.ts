import { expect, it } from "vitest";
import { packageChange } from "./change";

it.each([
  [undefined, "1.0.0", "install"],
  ["1.2.0", "1.2.0", "reinstall"],
  ["1.9.0", "1.10.0", "update"],
  // A prerelease comes before its release, and its numbers count as numbers.
  ["1.3.0-beta.2", "1.3.0", "update"],
  ["1.3.0", "1.3.0-beta.2", "downgrade"],
  ["1.3.0-beta.10", "1.3.0-beta.9", "downgrade"],
  // SemVer gives these no order, so the installer must not claim one.
  ["1.3.0+a", "1.3.0+b", "replace"],
  ["2024.1", "1.0.0", "replace"],
] as const)("from %s to %s is: %s", (installed, offered, change) => {
  expect(packageChange(installed, offered)).toBe(change);
});
