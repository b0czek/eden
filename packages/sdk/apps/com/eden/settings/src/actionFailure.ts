import type {
  SettingsPanelError,
  SettingsPanelLocalizedText,
} from "@edenapp/types";
import { onCleanup } from "solid-js";

/** What the node that ran an action shows of the action's failure itself. */
export interface FailureDisplay {
  /** The invocation members whose failure text the node shows by its fields. */
  fields: readonly string[];
  /** The node shows the failure's title and detail itself, as an open dialog does. */
  notice?: boolean;
  /**
   * Whether the node can still show the failure. An action can end after its
   * node is gone, for example after the operator left the panel and returned.
   */
  shown: () => boolean;
}

/**
 * The failure display of the calling component. It stops being shown when
 * the component unmounts, or when `open` turns false.
 */
export function useFailureDisplay(
  fields: () => readonly string[],
  options: { notice?: boolean; open?: () => boolean } = {},
): () => FailureDisplay {
  let mounted = true;
  onCleanup(() => {
    mounted = false;
  });
  const shown = () => mounted && (options.open?.() ?? true);
  return () => ({ fields: fields(), notice: options.notice, shown });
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

/**
 * Whether the panel shows the failure as its notice: everything the node that
 * ran the action does not show, or all of it when that node is gone.
 */
export function panelShowsFailure(
  error: SettingsPanelError | undefined,
  display: FailureDisplay | undefined,
): boolean {
  const node = display?.shown() ? display : undefined;
  return node?.notice !== true && needsFailureNotice(error, node);
}
