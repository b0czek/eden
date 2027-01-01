import { For, Show } from "solid-js";
import { restartsHost } from "../blocker";
import { packageChange } from "../change";
import { localized, t } from "../i18n";
import type { InspectedPackage } from "../inspection";
import type { Installer } from "../installer";
import { Access } from "./Access";
import { Footer } from "./Footer";
import { Notice } from "./Notice";

/** The summary is the confirmation, so the button says what will happen. */
export function ReadyStep(props: {
  installer: Installer;
  pkg: InspectedPackage;
  changed: boolean;
}) {
  const change = () =>
    packageChange(
      props.pkg.preview.existingVersion,
      props.pkg.manifest.version,
    );
  const removed = () => {
    const { preview } = props.pkg;
    return preview.kind === "app" ? preview.incompatibleDlcs : [];
  };
  const host = () => {
    const { preview } = props.pkg;
    return preview.kind === "dlc" ? localized(preview.host?.name) : "";
  };
  /** The installed name, when the new package does not carry it. */
  const replaced = () => {
    const name = localized(props.pkg.installed?.name);
    return name === localized(props.pkg.manifest.name) ? undefined : name;
  };
  return (
    <>
      <div class="installer-body">
        <Show when={props.changed}>
          <Notice tone="warning" role="alert">
            {t("installer.changed")}
          </Notice>
        </Show>
        <Show when={replaced()}>
          {(app) => (
            <Notice tone="warning">
              {t("installer.replaces", { app: app() })}
            </Notice>
          )}
        </Show>
        <Show when={change() === "downgrade"}>
          <Notice tone="warning">{t("installer.older")}</Notice>
        </Show>
        <Show when={change() === "reinstall"}>
          <Notice tone="info">{t("installer.same")}</Notice>
        </Show>
        <Show when={removed().length > 0}>
          <Notice tone="warning">
            {t("installer.removedAddons")}
            <ul class="installer-list">
              <For each={removed()}>
                {(addon) => <li>{localized(addon.name)}</li>}
              </For>
            </ul>
          </Notice>
        </Show>
        <Show when={restartsHost(props.pkg)}>
          <Notice tone="warning">
            {t("installer.hostRestarts", { app: host() })}
          </Notice>
        </Show>
        <Access pkg={props.pkg} />
        <Show when={localized(props.pkg.manifest.description)}>
          {(description) => (
            <section>
              <h2>{t("installer.fromAuthor")}</h2>
              <p>{description()}</p>
            </section>
          )}
        </Show>
      </div>
      <Footer
        cancels
        onClose={props.installer.close}
        action={{
          label: t(`installer.${change()}`),
          destructive: change() === "downgrade" || removed().length > 0,
          run: props.installer.install,
        }}
      />
    </>
  );
}
