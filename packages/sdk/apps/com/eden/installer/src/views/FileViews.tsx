import { FiAlertTriangle, FiPackage } from "solid-icons/fi";
import { Show } from "solid-js";
import { failureReason } from "../failure";
import { t } from "../i18n";
import type { Installer, Screen } from "../installer";
import { Details } from "./Details";
import { Footer } from "./Footer";

type At<K extends Screen["kind"]> = Extract<Screen, { kind: K }>;

export function ReadingView(props: { installer: Installer }) {
  return (
    <>
      <div class="installer-body installer-message" role="status">
        <span class="eden-spinner" aria-hidden="true" />
        <p>{t("installer.reading")}</p>
      </div>
      <Footer cancels onClose={props.installer.close} />
    </>
  );
}

export function NoFileView(props: {
  installer: Installer;
  screen: At<"no-file">;
}) {
  return (
    <>
      <div class="installer-body installer-message">
        <FiPackage size={48} aria-hidden="true" />
        <p>{t("installer.noFile")}</p>
        <Show when={props.screen.pickerError}>
          {(message) => (
            <div role="alert">
              <p>{t("installer.pickerFailed")}</p>
              <Details text={message()} />
            </div>
          )}
        </Show>
      </div>
      <Footer
        onClose={props.installer.close}
        action={{
          label: t("installer.chooseFile"),
          run: props.installer.choose,
        }}
      />
    </>
  );
}

export function UnreadableView(props: {
  installer: Installer;
  screen: At<"unreadable">;
}) {
  const reason = () => failureReason(props.screen.message);
  return (
    <>
      <div class="installer-body installer-message" role="alert">
        <FiAlertTriangle
          size={48}
          class="installer-danger"
          aria-hidden="true"
        />
        <h1>{t("installer.unreadable")}</h1>
        <Show when={reason() !== "unknown"}>
          <p>{t(`installer.failure.${reason()}`)}</p>
        </Show>
        <Details
          text={`${props.screen.location.path}\n${props.screen.message}`}
        />
      </div>
      <Footer
        onClose={props.installer.close}
        action={{
          label: t("installer.checkAgain"),
          run: props.installer.recheck,
        }}
      />
    </>
  );
}
