import type {
  SettingsPanelActionBinding,
  SettingsPanelCollectionNode,
  SettingsPanelConfirmation,
  SettingsPanelLocalizedText,
  SettingsPanelNode,
  SettingsPanelStatusNode,
} from "@edenapp/types";
import type { ActionConfirmation } from "../../actionConfirmation";
import { getLocalizedValue, locale, t } from "../../i18n";

export const localized = (value?: SettingsPanelLocalizedText) =>
  value ? getLocalizedValue(value, locale()) : "";

export const badgeClass = (tone?: string) =>
  tone && tone !== "neutral" ? ` eden-badge-${tone}` : "";

export const withParams = (binding: SettingsPanelActionBinding) =>
  binding.params === undefined ? {} : { params: binding.params };

type InteractiveNode = Exclude<
  SettingsPanelNode,
  SettingsPanelStatusNode | SettingsPanelCollectionNode
>;

const isConfirmationObject = (
  value: NonNullable<InteractiveNode["confirmation"]>,
): value is SettingsPanelConfirmation =>
  typeof value === "object" && "confirmLabel" in value;

/** The confirmation a node asks for before its action runs, if any. */
export const nodeConfirmation = (
  node: InteractiveNode,
): ActionConfirmation | undefined => {
  const confirmation = node.confirmation;
  if (confirmation === undefined) return undefined;
  if (isConfirmationObject(confirmation))
    return {
      title: localized(confirmation.title),
      body: confirmation.body && localized(confirmation.body),
      tone: confirmation.tone ?? "neutral",
      confirmLabel: localized(confirmation.confirmLabel),
      cancelLabel:
        confirmation.cancelLabel && localized(confirmation.cancelLabel),
    };
  return {
    title: localized(node.label),
    body: localized(confirmation),
    tone:
      node.kind === "button" && node.tone === "danger" ? "danger" : "neutral",
    confirmLabel:
      node.kind === "button"
        ? localized(node.label)
        : node.kind === "dialog"
          ? localized(node.dialog.submitLabel)
          : t("settings.confirmChange"),
  };
};

/** The ID of the text that explains why a node is disabled, if it shows one. */
export const disabledReasonId = (
  path: string,
  reason: SettingsPanelLocalizedText | undefined,
) => (reason ? `${path}-disabled-reason` : undefined);

/** Joins the IDs of the elements that describe a control. */
export const describedBy = (...ids: (string | undefined)[]) =>
  ids.filter(Boolean).join(" ") || undefined;
