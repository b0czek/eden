import * as fs from "node:fs/promises";
import * as path from "node:path";
import { expect, test } from "@playwright/test";
import { APP_ID } from "../../../../../tests/electron/support/fixtures.js";
import { useElectronHost } from "../../../../../tests/electron/support/host.js";

const pickerId = "com.eden.file-picker";

test.describe("File Picker new folder", () => {
  const getHost = useElectronHost({
    fixtures: ["integration"],
    apps: [pickerId],
    launchFixture: true,
  });

  test("explains a refused name in the dialog and opens the created folder", async () => {
    const host = getHost();
    await fs.mkdir(path.join(host.homeDirectory, "taken"));
    await host.evaluateApp(
      APP_ID,
      `window.edenAPI.shellCommand('file-picker/open', {
        mode: 'save',
        suggestedName: 'program.nc',
        canCreateDirectories: true,
      })`,
    );
    const findPicker = () =>
      host.electronApp
        ?.context()
        .pages()
        .find((page) => page.url().includes(pickerId));
    await expect.poll(() => findPicker() !== undefined).toBe(true);
    const picker = findPicker();
    if (!picker) throw new Error("File picker page unavailable");

    await picker.getByRole("button", { name: "New Folder" }).click();
    const dialog = picker.getByRole("dialog", { name: "New Folder" });
    const name = dialog.getByRole("textbox");
    await name.fill("taken");
    await name.press("Enter");
    await expect(dialog).toContainText(
      "A folder with this name already exists",
    );

    await name.fill("programs");
    await name.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect(
      picker.getByRole("button", { name: "Edit path", exact: true }),
    ).toHaveText("/programs");
    await expect(picker.getByLabel("File name")).toHaveValue("program.nc");
  });
});
