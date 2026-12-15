import * as v from "valibot";
import type { SdkContext } from "../../api/sdk-context";
import type { SettingsDisplay } from "./service";

const panelIdSchema = v.pipe(v.string(), v.nonEmpty());

export function createSettingsDisplaySdkController({
  display,
  sdk,
}: {
  display: SettingsDisplay;
  sdk: SdkContext;
}) {
  return {
    openPanel: (panelId: string) =>
      sdk.effect(() => display.openPanel(v.parse(panelIdSchema, panelId))),
  };
}
