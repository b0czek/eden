import { expect, test } from "@playwright/test";
import { APP_ID } from "../../../../../tests/electron/support/fixtures.js";
import { useElectronHost } from "../../../../../tests/electron/support/host.js";

const pickerId = "com.eden.file-picker";

test.describe("File Picker save name", () => {
  const getHost = useElectronHost({
    fixtures: ["integration"],
    apps: [pickerId],
    launchFixture: true,
  });

  for (const { fileType, typed, saved } of [
    { fileType: "All supported files", typed: "setup", saved: "/setup.nc" },
    { fileType: "All supported files", typed: "a.txt", saved: "/a.txt" },
    { fileType: "All files", typed: "setup", saved: "/setup" },
  ]) {
    test(`saves "${typed}" under "${fileType}" as "${saved}"`, async () => {
      const host = getHost();
      await host.evaluateApp(
        APP_ID,
        `(async () => {
          window.savedPath = undefined;
          await window.edenAPI.subscribe('file-picker/closed', (result) => {
            window.savedPath = result.locations?.[0].path;
          });
          await window.edenAPI.shellCommand('file-picker/open', {
            mode: 'save',
            suggestedName: 'program.nc',
            filters: [{ name: 'Programs', extensions: ['ngc', 'nc'] }],
          });
        })()`,
      );
      const findPicker = () =>
        host.electronApp
          ?.context()
          .pages()
          .find((page) => page.url().includes(pickerId));
      await expect.poll(() => findPicker() !== undefined).toBe(true);
      const picker = findPicker();
      if (!picker) throw new Error("File picker page unavailable");

      await expect(picker.getByLabel("File name")).toHaveValue("program.nc");
      await picker.getByLabel("File type").selectOption({ label: fileType });
      await picker.getByLabel("File name").fill(typed);
      await picker.getByRole("button", { name: "Save", exact: true }).click();
      await expect
        .poll(() => host.evaluateApp(APP_ID, "window.savedPath"))
        .toBe(saved);
    });
  }
});
