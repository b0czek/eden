import type {
  SettingsPanelError,
  SettingsPanelLocalizedText,
} from "@edenapp/types";

/** What the node that ran an action shows of the action's failure itself. */
export interface FailureDisplay {
  /** The invocation members whose failure text the node shows by its fields. */
  fields: readonly string[];
  /** The node shows the failure's title and detail itself, as an open dialog does. */
  notice?: boolean;
}

/**
 * The failure's field texts when every one names a field in `display`. They
 * are shown next to those fields.
 */
export function placedFieldIssues(
  error: SettingsPanelError | undefined,
  display: FailureDisplay | undefined,
): Readonly<Record<string, SettingsPanelLocalizedText>> | undefined {
  const issues = error?.failure?.fields;
  if (!issues || !display) return undefined;
  const names = Object.keys(issues);
  return names.length > 0 &&
    names.every((name) => display.fields.includes(name))
    ? issues
    : undefined;
}

/**
 * Whether the failure's title and detail must be shown, not only its field
 * texts. An action whose outcome is unknown may have happened, so that is
 * always said.
 */
export function needsFailureNotice(
  error: SettingsPanelError | undefined,
  display: FailureDisplay | undefined,
): boolean {
  if (!error) return false;
  return (
    !placedFieldIssues(error, display) || error.failure?.outcome === "unknown"
  );
}

/** Whether the panel shows the failure as its notice. */
export function panelShowsFailure(
  error: SettingsPanelError | undefined,
  display: FailureDisplay | undefined,
): boolean {
  return display?.notice !== true && needsFailureNotice(error, display);
}
