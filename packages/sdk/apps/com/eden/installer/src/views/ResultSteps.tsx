import { Show } from "solid-js";
import { failureReason } from "../failure";
import { t } from "../i18n";
import type { InspectedPackage } from "../inspection";
import type { Installer, Step } from "../installer";
import { Details } from "./Details";
import { Footer } from "./Footer";
import { Notice } from "./Notice";

export function InstalledStep(props: {
  installer: Installer;
  pkg: InspectedPackage;
  step: Extract<Step, { kind: "installed" }>;
}) {
  return (
    <>
      <div class="installer-body">
        <Notice tone="success" role="status">
          {t("installer.installed", { version: props.pkg.manifest.version })}
        </Notice>
        <Show when={props.step.openError}>
          {(message) => (
            <Notice tone="danger" role="alert">
              {t("installer.openFailed")}
              <Details text={message()} />
            </Notice>
          )}
        </Show>
      </div>
      <Footer
        onClose={props.installer.close}
        action={
          props.step.canOpen
            ? { label: t("installer.openApp"), run: props.installer.openApp }
            : undefined
        }
      />
    </>
  );
}

export function FailedStep(props: {
  installer: Installer;
  step: Extract<Step, { kind: "failed" }>;
}) {
  return (
    <>
      <div class="installer-body">
        <Notice tone="danger" role="alert">
          <strong>{t("installer.failed")}</strong>
          <p>{t(`installer.failure.${failureReason(props.step.message)}`)}</p>
          <Details text={props.step.message} />
        </Notice>
      </div>
      <Footer
        onClose={props.installer.close}
        action={{
          label: t("installer.tryAgain"),
          run: props.installer.install,
        }}
      />
    </>
  );
}
