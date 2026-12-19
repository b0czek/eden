import type {
  ActionInfo,
  InputSource,
  ShortcutActionBindings,
  ShortcutTrigger,
} from "@edenapp/types";

/** The state that the panel shows, as Eden last reported it. */
export interface ShortcutsData {
  actions: ActionInfo[];
  bindings: ShortcutActionBindings[];
  sources: InputSource[];
}

export interface ShortcutRowModel {
  actionId: string;
  /** Undefined for a broken entry, whose action no installed app declares. */
  action?: ActionInfo;
  entry: ShortcutActionBindings;
}

export interface ShortcutGroup {
  /** The owner's app ID, or undefined for broken entries. */
  ownerId?: string;
  owner?: ActionInfo["owner"];
  rows: ShortcutRowModel[];
}

/** The owner of Eden's own actions. */
export const SHELL_OWNER = "eden";

/** Whether the action is a shell action that opens an app (`eden/open/<appId>`). */
export const opensApp = (actionId: string) =>
  actionId.startsWith(`${SHELL_OWNER}/open/`);

const EMPTY_ENTRY = (actionId: string): ShortcutActionBindings => ({
  actionId,
  bindings: [],
  lostDefaults: [],
  broken: false,
});

/** Group actions by owner in `action/list` order. Broken entries come last. */
export function groupShortcuts(data: ShortcutsData): ShortcutGroup[] {
  const entries = new Map(
    data.bindings.map((entry) => [entry.actionId, entry]),
  );
  const groups: ShortcutGroup[] = [];
  for (const action of data.actions) {
    let group = groups.at(-1);
    if (group?.ownerId !== action.owner.appId) {
      group = { ownerId: action.owner.appId, owner: action.owner, rows: [] };
      groups.push(group);
    }
    group.rows.push({
      actionId: action.id,
      action,
      entry: entries.get(action.id) ?? EMPTY_ENTRY(action.id),
    });
  }
  const broken = data.bindings.filter((entry) => entry.broken);
  if (broken.length > 0)
    groups.push({
      rows: broken.map((entry) => ({ actionId: entry.actionId, entry })),
    });
  return groups;
}

export const sameTrigger = (left: ShortcutTrigger, right: ShortcutTrigger) =>
  left.source === right.source && left.key === right.key;

/** The source label and key label that the user sees for a trigger. */
export function describeTrigger(
  trigger: ShortcutTrigger,
  sources: readonly InputSource[],
  keyboardLabel: string,
): { source: string; key: string } {
  if (trigger.source === "keyboard")
    return { source: keyboardLabel, key: trigger.key };
  const source = sources.find((candidate) => candidate.id === trigger.source);
  const key = source?.keys.find((candidate) => candidate.id === trigger.key);
  return {
    source: source?.label ?? trigger.source,
    key: key?.label ?? trigger.key,
  };
}

/**
 * The groups with only the rows whose action, group, or bound key contains
 * `query`, ignoring case. A blank query keeps every row.
 */
export function filterGroups(
  groups: readonly ShortcutGroup[],
  query: string,
  texts: {
    group: (group: ShortcutGroup) => string;
    row: (row: ShortcutRowModel) => string[];
  },
): ShortcutGroup[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...groups];
  const matches = (text: string) => text.toLocaleLowerCase().includes(needle);
  return groups.flatMap((group) => {
    if (matches(texts.group(group))) return [group];
    const rows = group.rows.filter((row) => texts.row(row).some(matches));
    return rows.length > 0 ? [{ ...group, rows }] : [];
  });
}
