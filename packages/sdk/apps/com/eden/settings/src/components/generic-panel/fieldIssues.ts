import type {
  SettingsPanelValidation,
  SettingsPanelValue,
} from "@edenapp/types";
// Eden's field rule checker is shared with the settings panel service.
import {
  checkSettingsFieldValue,
  type SettingsFieldIssue,
} from "../../../../../../../src/settings/field-rules";
import { t } from "../../i18n";

const issueMessage = (issue: SettingsFieldIssue): string => {
  switch (issue.code) {
    case "number":
      return t("settings.validation.number");
    case "required":
      return t("settings.validation.required");
    case "minLength":
      return t("settings.validation.minLength", { count: issue.limit });
    case "maxLength":
      return t("settings.validation.maxLength", { count: issue.limit });
    case "pattern":
      return t("settings.validation.pattern");
    case "min":
      return t("settings.validation.min", { limit: issue.limit });
    case "max":
      return t("settings.validation.max", { limit: issue.limit });
    case "step":
      return t("settings.validation.step", { step: issue.step });
    case "choice":
      return t("settings.validation.choice");
  }
};

/**
 * The localized message for the first view rule that `value` breaks, if any.
 * View rules keep the meaning of the HTML attributes of the same names.
 */
export const fieldIssue = (
  value: SettingsPanelValue | undefined,
  rules: SettingsPanelValidation | undefined,
): string | undefined => {
  // Like HTML, text rules do not apply to an empty field that is not required.
  if (value === "" && !rules?.required) return undefined;
  // Like HTML's pattern attribute, a view's pattern must match the whole value.
  const issue = checkSettingsFieldValue(
    value,
    rules?.pattern ? { ...rules, pattern: `^(?:${rules.pattern})$` } : rules,
  );
  return issue && issueMessage(issue);
};
