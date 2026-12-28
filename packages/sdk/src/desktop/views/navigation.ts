import { appHostname } from "../../applications/packages/app-frontends";
import { log } from "../../platform/logging/logger";
import type { PlatformWebContents } from "../../platform/ports/types";
import { APP_SCHEME } from "../../platform/resources/schemes";

interface NavigationEvent {
  url: string;
  isMainFrame: boolean;
  preventDefault(): void;
}

/**
 * Keep an app view on the address of its app: a page there has the app's
 * access to Eden. A frontend on an HTTP server keeps the origin of its entry.
 */
export function restrictNavigation(
  contents: Pick<PlatformWebContents, "on">,
  appId: string,
  remoteEntry?: string,
): void {
  const { protocol, host } = new URL(
    remoteEntry ?? `${APP_SCHEME}://${appHostname(appId)}`,
  );
  const check = (event: NavigationEvent) => {
    if (!event.isMainFrame) return;
    const target = URL.canParse(event.url) ? new URL(event.url) : undefined;
    if (target?.protocol === protocol && target.host === host) return;
    event.preventDefault();
    log.warn(
      `Refused to open ${target?.origin === "null" ? target.protocol : target?.origin} in the window of ${appId}`,
    );
  };
  contents.on("will-navigate", check);
  contents.on("will-redirect", check);
}
