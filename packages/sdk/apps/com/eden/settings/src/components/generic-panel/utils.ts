import type {
  SettingsPanelActionBinding,
  SettingsPanelLocalizedText,
} from "@edenapp/types";
import { getLocalizedValue, locale } from "../../i18n";

export const localized = (value?: SettingsPanelLocalizedText) =>
  value ? getLocalizedValue(value, locale()) : "";

export const badgeClass = (tone?: string) =>
  tone && tone !== "neutral" ? ` eden-badge-${tone}` : "";

export const withParams = (binding: SettingsPanelActionBinding) =>
  binding.params === undefined ? {} : { params: binding.params };

/** The ID of the text that explains why a node is disabled, if it shows one. */
export const disabledReasonId = (
  path: string,
  reason: SettingsPanelLocalizedText | undefined,
) => (reason ? `${path}-disabled-reason` : undefined);

/** Joins the IDs of the elements that describe a control. */
export const describedBy = (...ids: (string | undefined)[]) =>
  ids.filter(Boolean).join(" ") || undefined;
