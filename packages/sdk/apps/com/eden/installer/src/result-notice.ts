import { notification } from "@edenapp/tablets";
import type { PackageManifest } from "@edenapp/types";
import { failureReason } from "./failure";
import { localized, t } from "./i18n";
import type { Step } from "./installer";

/** Tells the result of an installation whose window the user closed. */
export async function announceResult(
  manifest: PackageManifest,
  step: Exclude<Step, { kind: "installing" }>,
) {
  const name = localized(manifest.name);
  if (step.kind === "installed") {
    await notification.push(
      name,
      t("installer.installed", { version: manifest.version }),
      { type: "success" },
    );
    return;
  }
  const reason =
    step.kind === "ready"
      ? t("installer.changed")
      : t(`installer.failure.${failureReason(step.message)}`);
  await notification.push(
    name,
    `${t("installer.failed")} ${reason}`,
    // Stays until the user dismisses it.
    { type: "danger", timeout: 0 },
  );
}
