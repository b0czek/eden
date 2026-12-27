import { Match, Switch } from "solid-js";
import { findBlocker } from "../blocker";
import type { Installer, Screen, Step } from "../installer";
import { BlockedStep } from "./BlockedStep";
import { InstallingStep } from "./InstallingStep";
import { PackageHeader } from "./PackageHeader";
import { ReadyStep } from "./ReadyStep";
import { FailedStep, InstalledStep } from "./ResultSteps";

/** The package stays in the header while the steps change below it. */
export function PackageView(props: {
  installer: Installer;
  screen: Extract<Screen, { kind: "package" }>;
}) {
  const pkg = () => props.screen.pkg;
  const at = <K extends Step["kind"]>(kind: K) => {
    const { step } = props.screen;
    return step.kind === kind
      ? (step as Extract<Step, { kind: K }>)
      : undefined;
  };
  const from = () => {
    const { manifest, preview } = pkg();
    if (at("installed") || preview.existingVersion === manifest.version)
      return undefined;
    return preview.existingVersion;
  };
  return (
    <>
      <PackageHeader pkg={pkg()} icon={props.screen.icon} from={from()} />
      <Switch>
        <Match when={at("ready") && findBlocker(pkg())}>
          {(blocker) => (
            <BlockedStep
              installer={props.installer}
              pkg={pkg()}
              blocker={blocker()}
            />
          )}
        </Match>
        <Match when={at("ready")}>
          {(step) => (
            <ReadyStep
              installer={props.installer}
              pkg={pkg()}
              changed={step().changed}
            />
          )}
        </Match>
        <Match when={at("installing")}>
          {(step) => (
            <InstallingStep installer={props.installer} step={step()} />
          )}
        </Match>
        <Match when={at("installed")}>
          {(step) => (
            <InstalledStep
              installer={props.installer}
              pkg={pkg()}
              step={step()}
            />
          )}
        </Match>
        <Match when={at("failed")}>
          {(step) => <FailedStep installer={props.installer} step={step()} />}
        </Match>
      </Switch>
    </>
  );
}
