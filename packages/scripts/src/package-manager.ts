export type PackageManager = "pnpm" | "yarn" | "npm";

/**
 * Builds the arguments that run a package script with extra arguments.
 *
 * npm needs a `--` separator before script arguments. pnpm and yarn forward
 * everything after the script name, and they pass a `--` through to the
 * script, where tools such as Vite read the following flags as positionals.
 */
export function runScriptArgs(
  packageManager: PackageManager,
  script: string,
  scriptArgs: readonly string[],
): string[] {
  return packageManager === "npm"
    ? ["run", script, "--", ...scriptArgs]
    : ["run", script, ...scriptArgs];
}
