import type { PackageManifest } from "@edenapp/types";
import type { InspectedPackage } from "./inspection";

type Name = PackageManifest["name"];

/** Why Eden would refuse the installation as things are now. */
export type Blocker =
  | { kind: "not-allowed" }
  | { kind: "protected" }
  | { kind: "protected-addon"; addon: Name }
  | { kind: "host-missing"; hostId: string }
  | { kind: "host-incompatible"; host: Name; detail: string }
  | { kind: "running"; app: Name }
  /** A running app without a window, which the user cannot close. */
  | { kind: "running-daemon"; app: Name };

export function findBlocker(pkg: InspectedPackage): Blocker | undefined {
  const { manifest, preview, installed } = pkg;
  if (!pkg.allowed) return { kind: "not-allowed" };
  if (!preview.replaceable) {
    const addon =
      preview.kind === "app" &&
      preview.incompatibleDlcs.find(({ isPrebuilt }) => isPrebuilt);
    return addon
      ? { kind: "protected-addon", addon: addon.name }
      : { kind: "protected" };
  }
  if (preview.kind === "dlc" && !preview.host)
    return {
      kind: "host-missing",
      hostId: manifest.kind === "dlc" ? manifest.hostAppId : manifest.id,
    };
  if (preview.kind === "dlc" && preview.host && preview.compatibilityErrors[0])
    return {
      kind: "host-incompatible",
      host: preview.host.name,
      detail: preview.compatibilityErrors.join("\n"),
    };
  if (preview.hostRunning && !restartsHost(pkg)) {
    // The installed app is the one that runs, whatever the new one is.
    const app = preview.kind === "dlc" ? preview.host : installed;
    const daemon = app?.kind !== "dlc" && !app?.frontend;
    return {
      kind: daemon ? "running-daemon" : "running",
      app: app?.name ?? manifest.name,
    };
  }
  return undefined;
}

/**
 * Whether Eden itself stops the running host and starts it again. An Eden that
 * cannot do this does not report it, and then the host blocks the add-on.
 */
export function restartsHost({ preview }: InspectedPackage): boolean {
  return "hostRestarts" in preview && preview.hostRestarts === true;
}
