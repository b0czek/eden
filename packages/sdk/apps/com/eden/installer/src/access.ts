import type { AppManifest, PackageManifest } from "@edenapp/types";

/** What each line of the summary covers, from the most to the least power. */
const PERMISSIONS = {
  power: ["system/power"],
  packages: ["package/manage"],
  users: ["user/manage"],
  session: ["session/manage"],
  processes: ["process/manage", "daemon/manage"],
  systemSettings: ["settings/panels"],
  allData: ["db/superuser", "settings/superuser"],
  filesWrite: ["fs/write"],
  filesRead: ["fs/read"],
  filesPath: ["fs/resolve"],
  media: [],
  drivesEject: ["volume/eject"],
  drivesRead: ["volume/read"],
  windows: ["view/manage"],
  systemInterface: [
    "notification/display",
    "tray/display",
    "context-menu/display",
    "file-picker/display",
  ],
  appearance: ["appearance/manage"],
  shortcutsManage: ["shortcut/manage"],
  shortcutsRead: ["shortcut/read", "action/read"],
  keys: ["input/source"],
  usersRead: ["user/identity", "user/grants", "session/read"],
  password: ["user/session"],
  appsRead: ["package/read", "process/read", "daemon/read"],
  otherApps: ["appbus/connect", "appbus/expose"],
  tray: ["tray/register"],
  ownData: ["db/rw", "settings/rw"],
} as const satisfies Record<string, readonly string[]>;

type AccessLine = keyof typeof PERMISSIONS;

export type AppAccess =
  /** A backend is an unrestricted Node.js process: permissions do not bind it. */
  | { kind: "full" }
  /** The `*` permission: every command that Eden has. */
  | { kind: "everything" }
  | {
      kind: "listed";
      lines: AccessLine[];
      /** Requests that no line describes, as the manifest spells them. */
      unknown: string[];
    };

/** Eden's own matching: `*`, `namespace/*`, or the exact permission. */
function covers(pattern: string, permission: string): boolean {
  if (pattern === permission) return true;
  return pattern.endsWith("/*") && permission.startsWith(pattern.slice(0, -1));
}

/** Presets that unlock more than the permission that they are named after. */
const PRESETS: Record<string, string[]> = {
  "daemon/manage": ["daemon/read", "daemon/manage"],
  "shortcut/manage": ["action/read", "shortcut/read", "shortcut/manage"],
};

/** The host that serves the app, when its window is not part of the package. */
export function remoteHost(manifest: PackageManifest): string | undefined {
  const entry = manifest.kind === "dlc" ? undefined : manifest.frontend?.entry;
  return entry && /^https?:/i.test(entry) ? new URL(entry).host : undefined;
}

/**
 * What every window can do without asking: permissions govern Eden's commands,
 * not the web platform. A window from the package has the reach of local pages.
 */
const unasked = (manifest: AppManifest): AccessLine[] =>
  remoteHost(manifest) ? ["media"] : ["filesRead", "media"];

function requestedPermissions(manifest: AppManifest): string[] {
  const fromGrants = (manifest.grants ?? []).flatMap((grant) =>
    grant.scope === "preset"
      ? (PRESETS[grant.preset] ?? [grant.preset])
      : (grant.permissions ?? []),
  );
  return [...new Set([...(manifest.permissions ?? []), ...fromGrants])];
}

export function appAccess(manifest: AppManifest): AppAccess {
  if (manifest.backend) return { kind: "full" };
  const requested = requestedPermissions(manifest);
  if (requested.includes("*")) return { kind: "everything" };
  const describes = (line: AccessLine, pattern: string) =>
    PERMISSIONS[line].some((permission: string) => covers(pattern, permission));
  const lines = Object.keys(PERMISSIONS) as AccessLine[];
  return {
    kind: "listed",
    lines: lines.filter(
      (line) =>
        unasked(manifest).includes(line) ||
        requested.some((pattern) => describes(line, pattern)),
    ),
    unknown: requested.filter(
      (pattern) => !lines.some((line) => describes(line, pattern)),
    ),
  };
}
