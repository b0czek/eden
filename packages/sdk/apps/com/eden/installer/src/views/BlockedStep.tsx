import { Show } from "solid-js";
import type { Blocker } from "../blocker";
import { localized, t } from "../i18n";
import type { InspectedPackage } from "../inspection";
import type { Installer } from "../installer";
import { Details } from "./Details";
import { Footer } from "./Footer";
import { Notice } from "./Notice";

/** Eden would refuse the installation: why, and what the user can do. */
export function BlockedStep(props: {
  installer: Installer;
  pkg: InspectedPackage;
  blocker: Blocker;
}) {
  const reason = () => {
    const { blocker } = props;
    switch (blocker.kind) {
      case "protected":
        return t("installer.blocked.protected", {
          app: localized(props.pkg.manifest.name),
        });
      case "protected-addon":
        return t("installer.blocked.protected-addon", {
          addon: localized(blocker.addon),
        });
      case "host-missing":
        return t("installer.blocked.host-missing", { app: blocker.hostId });
      case "host-incompatible":
        return t("installer.blocked.host-incompatible", {
          app: localized(blocker.host),
        });
      case "running":
      case "running-daemon":
        return t(`installer.blocked.${blocker.kind}`, {
          app: localized(blocker.app),
        });
      default:
        return t(`installer.blocked.${blocker.kind}`);
    }
  };
  const permanent = () =>
    props.blocker.kind === "protected" ||
    props.blocker.kind === "protected-addon" ||
    props.blocker.kind === "not-allowed";
  return (
    <>
      <div class="installer-body">
        <Notice tone="warning" role="alert">
          {reason()}
          <Show
            when={
              props.blocker.kind === "host-incompatible" && props.blocker.detail
            }
          >
            {(detail) => <Details text={detail()} />}
          </Show>
        </Notice>
      </div>
      <Footer
        onClose={props.installer.close}
        action={
          permanent()
            ? undefined
            : {
                label: t("installer.checkAgain"),
                run: props.installer.recheck,
              }
        }
      />
    </>
  );
}
