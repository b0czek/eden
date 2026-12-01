import type {
  SettingsPanelActionBinding,
  SettingsPanelButtonNode,
  SettingsPanelLocalizedText,
} from "@edenapp/types";
import type { ActionConfirmation } from "../../actionConfirmation";
import { getLocalizedValue, locale } from "../../i18n";

export const localized = (value?: SettingsPanelLocalizedText) =>
  value ? getLocalizedValue(value, locale()) : "";

export const badgeClass = (tone?: string) =>
  tone && tone !== "neutral" ? ` eden-badge-${tone}` : "";

export const withParams = (binding: SettingsPanelActionBinding) =>
  binding.params === undefined ? {} : { params: binding.params };

/** The confirmation a node asks for before its action runs, if any. */
export const nodeConfirmation = (
  node: SettingsPanelButtonNode,
): ActionConfirmation | undefined =>
  node.confirmation === undefined
    ? undefined
    : {
        title: localized(node.label),
        body: localized(node.confirmation),
        tone: node.tone === "danger" ? "danger" : "neutral",
        confirmLabel: localized(node.label),
      };
