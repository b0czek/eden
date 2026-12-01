import type {
  SettingsPanelError,
  SettingsPanelLocalizedText,
} from "@edenapp/types";

/**
 * The failure's field texts when every one names a field that the node which
 * ran the action shows. Such a failure is shown next to those fields only;
 * any other failure is shown as the panel's notice.
 */
export function placedFieldIssues(
  error: SettingsPanelError | undefined,
  fields: readonly string[] | undefined,
): Readonly<Record<string, SettingsPanelLocalizedText>> | undefined {
  const issues = error?.failure?.fields;
  if (!issues || !fields) return undefined;
  const names = Object.keys(issues);
  return names.length > 0 && names.every((name) => fields.includes(name))
    ? issues
    : undefined;
}
