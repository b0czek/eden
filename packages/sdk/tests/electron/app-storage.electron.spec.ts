import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { _electron as electron, expect, test } from "@playwright/test";
import { createElectronHost, type ElectronHost } from "./support/host";
import {
  createElectronProfile,
  disposeElectronProfile,
  type ElectronProfile,
} from "./support/profile";

const ISOLATED_ID = "com.eden.integration.isolated";
const NEIGHBOUR_ID = "com.eden.integration.neighbour.2";

/** Fill the storage that all local apps shared in earlier Eden versions. */
async function fillSharedStorage(
  { root, browserDirectory }: ElectronProfile,
  entries: Record<string, string>,
) {
  const app = await electron.launch({
    executablePath: require("electron") as unknown as string,
    args: [
      ...(process.platform === "linux" ? ["--ozone-platform=x11"] : []),
      `--user-data-dir=${browserDirectory}`,
      path.join(__dirname, "fixtures/blank-host.cjs"),
    ],
  });
  await app.evaluate(
    async ({ app: application, BrowserWindow, session }, { url, values }) => {
      await application.whenReady();
      const window = new BrowserWindow({ show: false });
      await window.loadURL(url);
      await window.webContents.executeJavaScript(
        `Object.assign(localStorage, ${JSON.stringify(values)}); 0`,
      );
      session.defaultSession.flushStorageData();
    },
    {
      url: pathToFileURL(path.join(root, "dist/edencss/eden.css")).href,
      values: entries,
    },
  );
  await app.close();
}

const storageOf = async (host: ElectronHost, appId: string) =>
  (await host.launchApp(appId)).evaluate(() => ({ ...localStorage }));

test("gives each app its own values of the storage that apps once shared", async () => {
  const profile = await createElectronProfile({
    additionalAppsDirectory: path.join(__dirname, "fixtures/isolation"),
  });
  let host: ElectronHost | undefined;
  try {
    await fillSharedStorage(profile, {
      [`${ISOLATED_ID}.view`]: '{"zoom":"2"}',
      [`${NEIGHBOUR_ID}:theme`]: "dark",
      [`${ISOLATED_ID}-other.view`]: "of an app that is not installed",
      unowned: "of an unknown app",
    });
    host = await createElectronHost({}, profile);
    const isolated = await host.launchApp(ISOLATED_ID);
    expect(await isolated.evaluate(() => ({ ...localStorage }))).toEqual({
      [`${ISOLATED_ID}.view`]: '{"zoom":"2"}',
    });
    expect(await storageOf(host, NEIGHBOUR_ID)).toEqual({
      [`${NEIGHBOUR_ID}:theme`]: "dark",
    });

    // A value that the app removes later must not come back.
    await isolated.evaluate(() => localStorage.clear());
    await host.electronApp?.close();
    host.electronApp = undefined;
    host = await createElectronHost({}, profile);
    expect(await storageOf(host, ISOLATED_ID)).toEqual({});
  } finally {
    await (host ? host.dispose(test.info()) : disposeElectronProfile(profile));
  }
});
