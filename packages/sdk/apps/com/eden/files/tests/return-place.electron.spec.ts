import * as fs from "node:fs/promises";
import * as path from "node:path";
import { expect, test } from "@playwright/test";
import {
  attachContextMenu,
  CONTEXT_MENU_APP_ID,
} from "../../../../../tests/electron/support/context-menu.js";
import { useElectronHost } from "../../../../../tests/electron/support/host.js";

const appId = "com.eden.files";

test.describe("Files return place", () => {
  const getHost = useElectronHost({ apps: [appId, CONTEXT_MENU_APP_ID] });

  test("returns to the scroll position of a folder after going back and up", async () => {
    const host = getHost();
    for (let index = 100; index < 200; index += 1)
      await fs.mkdir(path.join(host.homeDirectory, `folder-${index}`));
    for (let index = 100; index < 200; index += 1)
      await fs.mkdir(
        path.join(host.homeDirectory, "folder-150", `inner-${index}`),
      );
    await fs.writeFile(path.join(host.homeDirectory, "notes.txt"), "");
    const page = await host.launchApp(appId);
    const list = page.locator(".explorer-content");
    const item = (name: string) =>
      page.locator(".file-item").filter({ hasText: name });
    const scrollTop = () =>
      list.evaluate((element) => Math.round(element.scrollTop));

    const returnsToPlace = async () => {
      for (const direction of ["Go Back", "Go Up"]) {
        await item("folder-150").scrollIntoViewIfNeeded();
        const before = await scrollTop();
        expect(before).toBeGreaterThan(0);
        await item("folder-150").dblclick();
        await expect(item("inner-100")).toBeInViewport();
        await page
          .getByRole("button", { name: direction, exact: true })
          .click();
        await expect(item("folder-150")).toBeInViewport();
        expect(await scrollTop()).toBe(before);
      }
    };
    await returnsToPlace();

    const menu = await attachContextMenu(host);
    await page
      .getByRole("button", { name: "Display Options", exact: true })
      .click();
    await menu.choose("List");
    await expect(page.locator(".file-list")).toHaveClass(/list-view/);
    await returnsToPlace();

    // The keyboard still moves the list from the restored position.
    await item("folder-150").click();
    for (let step = 0; step < 30; step += 1)
      await page.keyboard.press("ArrowDown");
    await expect(page.locator(".file-item.focused")).toBeInViewport();
    await expect(item("folder-150")).not.toBeInViewport();

    // A file chosen in the address bar wins over the saved position.
    await item("folder-150").dblclick();
    await expect(item("inner-100")).toBeInViewport();
    await page.getByRole("button", { name: "Edit path", exact: true }).click();
    await page.locator(".omnibox-input").fill("/notes");
    await page
      .locator(".suggestion-item")
      .filter({ hasText: "notes.txt" })
      .click();
    await expect(item("notes.txt")).toBeInViewport();
  });
});
