import { randomBytes } from "node:crypto";

export interface ViewCapability {
  webContentsId: number;
  /** The app or resource root that the capability opens. */
  target: string;
}

/**
 * Unguessable URL parts that each open one target to one web contents.
 *
 * Electron lets every page read a custom scheme and does not report which page
 * a worker request comes from. The URL itself must therefore prove the right
 * to read it.
 */
export function createViewCapabilities() {
  const byCapability = new Map<string, ViewCapability>();
  const byView = new Map<number, Map<string, string>>();

  /** The same web contents and target always receive the same capability. */
  function issue(webContentsId: number, target: string): string {
    const issued = byView.get(webContentsId) ?? new Map<string, string>();
    byView.set(webContentsId, issued);
    const existing = issued.get(target);
    if (existing) return existing;
    const capability = randomBytes(32).toString("base64url");
    byCapability.set(capability, { webContentsId, target });
    issued.set(target, capability);
    return capability;
  }

  function revokeView(webContentsId: number): void {
    for (const capability of byView.get(webContentsId)?.values() ?? [])
      byCapability.delete(capability);
    byView.delete(webContentsId);
  }

  return {
    issue,
    get: (capability: string) => byCapability.get(capability),
    hasView: (webContentsId: number) => byView.has(webContentsId),
    revokeView,
    clear() {
      byCapability.clear();
      byView.clear();
    },
  };
}
