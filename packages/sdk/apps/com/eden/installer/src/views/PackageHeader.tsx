import { FiArrowRight, FiPackage } from "solid-icons/fi";
import { createSignal, Show } from "solid-js";
import { localized, t } from "../i18n";
import type { InspectedPackage } from "../inspection";

/** Which package this is: icon, name, version, and author. */
export function PackageHeader(props: {
  pkg: InspectedPackage;
  icon?: string;
  /** The version that the installation replaces. */
  from?: string;
}) {
  const [broken, setBroken] = createSignal<string>();
  const icon = () => (props.icon === broken() ? undefined : props.icon);
  const host = () => {
    const { manifest, preview } = props.pkg;
    if (manifest.kind !== "dlc") return undefined;
    const installed = preview.kind === "dlc" ? preview.host : undefined;
    return localized(installed?.name) || manifest.hostAppId;
  };
  return (
    <header class="installer-header">
      <Show when={icon()} fallback={<FiPackage size={64} aria-hidden="true" />}>
        {(url) => (
          <img
            src={url()}
            alt=""
            width={64}
            height={64}
            onError={() => setBroken(url())}
          />
        )}
      </Show>
      <div class="installer-identity">
        <h1>{localized(props.pkg.manifest.name)}</h1>
        <Show when={host()}>
          {(app) => (
            <p class="installer-line">
              {t("installer.addonFor", { app: app() })}
            </p>
          )}
        </Show>
        <p class="installer-facts">
          <span class="installer-version installer-line">
            <Show
              when={props.from}
              fallback={t("installer.version", {
                version: props.pkg.manifest.version,
              })}
            >
              {(from) => (
                <>
                  {t("installer.version", { version: from() })}
                  <FiArrowRight
                    size={18}
                    role="img"
                    aria-label={t("installer.changesTo")}
                  />
                  <strong>{props.pkg.manifest.version}</strong>
                </>
              )}
            </Show>
          </span>
          <Show when={props.pkg.manifest.author}>
            {(author) => <span class="installer-line">{author()}</span>}
          </Show>
        </p>
        <p class="installer-id">{props.pkg.manifest.id}</p>
      </div>
    </header>
  );
}
