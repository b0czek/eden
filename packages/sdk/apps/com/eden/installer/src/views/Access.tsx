import { For, Match, Show, Switch } from "solid-js";
import { type AppAccess, appAccess, remoteHost } from "../access";
import { localized, t } from "../i18n";
import type { InspectedPackage } from "../inspection";
import { Notice } from "./Notice";

/** What the package can do on this device once it is installed. */
export function Access(props: { pkg: InspectedPackage }) {
  const access = (): AppAccess | undefined => {
    const { manifest } = props.pkg;
    return manifest.kind === "dlc" ? undefined : appAccess(manifest);
  };
  const listed = () => {
    const value = access();
    return value?.kind === "listed" ? value : undefined;
  };
  const host = () => {
    const { preview } = props.pkg;
    return preview.kind === "dlc" ? localized(preview.host?.name) : "";
  };
  return (
    <>
      <Show when={remoteHost(props.pkg.manifest)}>
        {(host) => (
          <Notice tone="warning">
            {t("installer.remote", { host: host() })}
          </Notice>
        )}
      </Show>
      <Switch fallback={<p>{t("installer.addonAccess", { app: host() })}</p>}>
        <Match when={access()?.kind === "full"}>
          <Notice tone="warning">{t("installer.fullAccess")}</Notice>
        </Match>
        <Match when={access()?.kind === "everything"}>
          <Notice tone="warning">{t("installer.everything")}</Notice>
        </Match>
        <Match when={listed()}>
          {(value) => (
            <section>
              <h2>{t("installer.accessTitle")}</h2>
              <ul class="installer-list">
                <For each={value().lines}>
                  {(line) => <li>{t(`installer.access.${line}`)}</li>}
                </For>
                <For each={value().unknown}>
                  {(permission) => (
                    <li>{t("installer.unknownAccess", { permission })}</li>
                  )}
                </For>
              </ul>
            </section>
          )}
        </Match>
      </Switch>
    </>
  );
}
