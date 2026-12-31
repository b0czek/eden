import * as fs from "node:fs/promises";
import * as path from "node:path";
import { expect, test } from "@playwright/test";
import { useElectronHost } from "../../../../../tests/electron/support/host.js";

const appId = "com.eden.files";

test.describe("Files return place", () => {
  const getHost = useElectronHost({ apps: [appId] });

  test("shows the folder the user left after going back and up", async () => {
    const host = getHost();
    for (let index = 100; index < 200; index += 1)
      await fs.mkdir(path.join(host.homeDirectory, `folder-${index}`));
    const page = await host.launchApp(appId);
    const folder = page.locator(".file-item").filter({ hasText: "folder-190" });

    for (const direction of ["Go Back", "Go Up"]) {
      await folder.dblclick();
      await expect(folder).toHaveCount(0);
      await page.getByRole("button", { name: direction, exact: true }).click();
      await expect(folder).toBeInViewport();
    }
  });
});
