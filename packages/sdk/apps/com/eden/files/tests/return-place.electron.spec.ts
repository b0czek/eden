import * as fs from "node:fs/promises";
import * as path from "node:path";
import { expect, test } from "@playwright/test";
import {
  attachContextMenu,
  CONTEXT_MENU_APP_ID,
} from "../../../../../tests/electron/support/context-menu.js";
import {
  type ElectronPage,
  useElectronHost,
} from "../../../../../tests/electron/support/host.js";

const appId = "com.eden.files";

const item = (page: ElectronPage, name: string) =>
  page.locator(".file-item").filter({ hasText: name });
const scrollTop = (page: ElectronPage) =>
  page
    .locator(".explorer-content")
    .evaluate((element) => Math.round(element.scrollTop));
const openFolder = async (page: ElectronPage) => {
  await item(page, "folder-30").dblclick();
  await expect(item(page, "inner.txt")).toBeVisible();
};
const press = (page: ElectronPage, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

test.describe("Files return place", () => {
  const getHost = useElectronHost({ apps: [appId, CONTEXT_MENU_APP_ID] });
  test.beforeAll(async () => {
    const home = getHost().homeDirectory;
    for (let index = 10; index < 50; index += 1)
      await fs.mkdir(path.join(home, `folder-${index}`));
    await fs.writeFile(path.join(home, "folder-30", "inner.txt"), "");
    await fs.writeFile(path.join(home, "notes.txt"), "");
  });
  test.afterEach(async () => {
    await getHost().executeHostCommand("process/stop", { appId });
  });

  test("returns to the position of a folder in each layout", async () => {
    const host = getHost();
    const menu = await attachContextMenu(host);
    const page = await host.launchApp(appId);
    const returnsWith = async (direction: string) => {
      await item(page, "folder-30").scrollIntoViewIfNeeded();
      // Playwright scrolls again when it retries a click, so read the position
      // at the double click that opens the folder.
      await item(page, "folder-30").evaluate((row) => {
        const list = row.closest(".explorer-content");
        row.addEventListener("dblclick", () => {
          document.body.dataset.leftAt = `${Math.round(list?.scrollTop ?? 0)}`;
        });
      });
      await openFolder(page);
      const leftAt = await page.evaluate(() =>
        Number(document.body.dataset.leftAt),
      );
      expect(leftAt).toBeGreaterThan(0);
      await press(page, direction);
      await expect(item(page, "folder-30")).toBeInViewport();
      expect(await scrollTop(page)).toBe(leftAt);
    };
    await returnsWith("Go Back");

    await press(page, "Display Options");
    await menu.choose("List");
    await expect(page.locator(".file-list")).toHaveClass(/list-view/);
    // The rows of the other layout have other positions.
    await expect(item(page, "folder-10")).toBeInViewport();
    await returnsWith("Go Up");
  });

  test("returns to the top after the folder was opened again from Places", async () => {
    const page = await getHost().launchApp(appId);
    await item(page, "folder-30").scrollIntoViewIfNeeded();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
    await press(page, "Home");
    await expect(item(page, "folder-10")).toBeInViewport();
    await item(page, "folder-10").dblclick();
    await expect(page.locator(".file-item")).toHaveCount(0);
    await press(page, "Go Back");
    await expect(item(page, "folder-10")).toBeInViewport();
  });

  test("still shows a file chosen by keyboard or in the address bar", async () => {
    const page = await getHost().launchApp(appId);
    await openFolder(page);
    await press(page, "Go Back");
    await item(page, "folder-30").click();
    for (let step = 0; step < 15; step += 1)
      await page.keyboard.press("ArrowDown");
    await expect(page.locator(".file-item.focused")).toBeInViewport();
    await expect(item(page, "folder-30")).not.toBeInViewport();

    await item(page, "folder-10").scrollIntoViewIfNeeded();
    await openFolder(page);
    await press(page, "Edit path");
    await page.locator(".omnibox-input").fill("/notes");
    await page
      .locator(".suggestion-item")
      .filter({ hasText: "notes.txt" })
      .click();
    await expect(item(page, "notes.txt")).toBeInViewport();
  });
});
