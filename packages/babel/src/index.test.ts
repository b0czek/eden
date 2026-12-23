import { expect, it } from "vitest";
import { createEdenI18n } from "./index.js";

it("offers the common labels, in English for a locale Eden lacks, under the app's own", async () => {
  const i18n = await createEdenI18n({
    resources: {
      pl: { translation: { common: { save: "Zapisz notatkę" } } },
    },
  });

  expect(i18n.t("common.cancel", { lng: "pl" })).toBe("Anuluj");
  expect(i18n.t("common.save", { lng: "pl" })).toBe("Zapisz notatkę");
  expect(i18n.t("common.cancel", { lng: "de" })).toBe("Cancel");
  expect(
    i18n.t("common.deleteConfirmation", { lng: "en", name: "a.txt" }),
  ).toBe("Are you sure you want to delete a.txt?");
});
