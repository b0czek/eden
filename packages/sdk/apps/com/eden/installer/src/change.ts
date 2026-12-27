import compare from "semver/functions/compare";
import valid from "semver/functions/valid";

/**
 * What an installation does to the version that is installed now. `replace` is
 * for two versions that SemVer cannot put in order.
 */
export type PackageChange =
  | "install"
  | "update"
  | "reinstall"
  | "downgrade"
  | "replace";

export function packageChange(
  installed: string | undefined,
  offered: string,
): PackageChange {
  if (installed === undefined) return "install";
  if (installed === offered) return "reinstall";
  if (!valid(installed) || !valid(offered)) return "replace";
  const order = compare(offered, installed);
  if (order === 0) return "replace";
  return order > 0 ? "update" : "downgrade";
}
