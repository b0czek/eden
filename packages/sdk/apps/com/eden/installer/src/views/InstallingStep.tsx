import { Show } from "solid-js";
import { t } from "../i18n";
import type { Installer } from "../installer";
import { Footer } from "./Footer";

/** The phases that Eden reports, in the words of the user. */
const PHASES = {
  "waiting-for-package-lock": "waiting",
  "extracting-archive": "extracting",
  "applying-transaction": "applying",
  "committing-transaction": "applying",
  "registering-package": "applying",
  "rolling-back-transaction": "restoring",
} as const;

export function InstallingStep(props: { installer: Installer }) {
  const phase = () =>
    PHASES[props.installer.phase() as keyof typeof PHASES] ?? "preparing";
  return (
    <>
      <div class="installer-body">
        <div class="installer-notice" role="status">
          <span class="eden-spinner eden-spinner-sm" aria-hidden="true" />
          <div>
            <strong>{t("installer.installing")}</strong>
            <p>{t(`installer.phase.${phase()}`)}</p>
          </div>
        </div>
        <p>{t("installer.closeWhileInstalling")}</p>
        <Show when={props.installer.next()}>
          {(location) => (
            <p>
              {t("installer.nextFile", {
                file: location().path.split("/").at(-1) ?? "",
              })}
            </p>
          )}
        </Show>
      </div>
      <Footer onClose={props.installer.closeWhenDone} />
    </>
  );
}
