import type { AppFrontends } from "../../src/applications/packages/app-frontends";

/** Loads pages without a package catalog, for tests of the view layer alone. */
export const directAppFrontends: AppFrontends = {
  load: (contents, appId, entry) =>
    contents.loadURL(`eden-app://${appId}/${entry}`),
  loadSystemPage: (contents, page) =>
    contents.loadURL(`eden-app://eden/${page}`),
};
