import * as fs from "node:fs/promises";
import * as path from "node:path";
import { expect, test } from "@playwright/test";
import {
  attachContextMenu,
  CONTEXT_MENU_APP_ID,
} from "../../../../../tests/electron/support/context-menu.js";
import { useElectronHost } from "../../../../../tests/electron/support/host.js";

const appId = "com.eden.files";

test.describe("Files item names", () => {
  const getHost = useElectronHost({ apps: [appId, CONTEXT_MENU_APP_ID] });

  test("creates a folder with a space and Polish letters, and refuses a path", async () => {
    const host = getHost();
    const menu = await attachContextMenu(host);
    const page = await host.launchApp(appId);
    await page.getByRole("button", { name: "New", exact: true }).click();
    await menu.choose("New Folder");
    const dialog = page.getByRole("dialog", {
      name: "New Folder",
      exact: true,
    });
    const confirm = dialog.getByRole("button", { name: "OK", exact: true });

    for (const refused of ["nested/folder", ".."]) {
      await dialog.getByRole("textbox").fill(refused);
      await confirm.click();
      await expect(dialog).toContainText("Invalid folder name");
    }

    await dialog.getByRole("textbox").fill("Wałki łożysk 2");
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.locator(".file-item").filter({ hasText: "Wałki łożysk 2" }),
    ).toBeVisible();
    const created = await fs.stat(
      path.join(host.homeDirectory, "Wałki łożysk 2"),
    );
    expect(created.isDirectory()).toBe(true);
  });
});
