import { Show } from "solid-js";
import { t } from "../i18n";
import type { Installer, Step } from "../installer";
import { Footer } from "./Footer";
import { Notice } from "./Notice";

/** The phases that Eden reports, in the words of the user. */
const PHASES = {
  "waiting-for-package-lock": "waiting",
  "extracting-archive": "extracting",
  "applying-transaction": "applying",
  "committing-transaction": "applying",
  "registering-package": "applying",
  "rolling-back-transaction": "restoring",
} as const;

export function InstallingStep(props: {
  installer: Installer;
  step: Extract<Step, { kind: "installing" }>;
}) {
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
        <Show when={props.step.refusedFile}>
          <Notice tone="warning" role="alert">
            {t("installer.busy")}
          </Notice>
        </Show>
      </div>
      <Footer onClose={props.installer.closeWhenDone} />
    </>
  );
}
