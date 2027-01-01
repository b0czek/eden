import type { PackageCatalog } from "../../applications/packages/catalog";
import type { DeclaredActions } from "./service";

/** The owner of the actions that the shell itself runs. */
export const SHELL_OWNER = "eden";

const OPEN = "open/";

/**
 * The shell's actions: one `open/<appId>` for each app that the launcher
 * lists. The list ignores the current user, because bindings are per machine;
 * the launch checks the user's grants.
 */
export function shellActions(catalog: PackageCatalog): DeclaredActions {
  return {
    id: SHELL_OWNER,
    name: "Eden",
    actions: catalog
      .listApps({ showRestricted: true })
      .map((app) => ({ id: `${OPEN}${app.id}`, label: app.name })),
  };
}

/** The app that a shell action ID opens, from the manifest action ID. */
export function shellOpenTarget(id: string): string | undefined {
  return id.startsWith(OPEN) ? id.slice(OPEN.length) : undefined;
}
