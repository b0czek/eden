import { isReservedKeyboardKey, normalizeKeyboardKey } from "@edenapp/genesis";
import type { ShortcutActionBindings, ShortcutOrigin } from "@edenapp/types";
import type { DeclaredActions } from "../actions/service";
import { KEYBOARD_SOURCE, parseTriggerId, triggerId } from "./triggers";

/** Stored overrides: trigger ID → action ID, or null to unbind a default. */
export type ShortcutOverrides = ReadonlyMap<string, string | null>;
/** Which app keeps a default keyboard key: canonical key → app ID. */
export type DefaultKeyOwners = ReadonlyMap<string, string>;

export interface BindingTableInput {
  /** Action owners: installed apps in registration order, then the shell. */
  apps: readonly DeclaredActions[];
  overrides: ShortcutOverrides;
  owners: DefaultKeyOwners;
  reserved: ReadonlySet<string>;
}

export interface BindingTable {
  /** Effective bindings: trigger ID → action and origin. */
  triggers: ReadonlyMap<string, { actionId: string; origin: ShortcutOrigin }>;
  /** Default bindings before overrides: trigger ID → action ID. */
  defaults: ReadonlyMap<string, string>;
  /** Default key owners after this resolution. */
  owners: DefaultKeyOwners;
  /** Declared action IDs. */
  actions: ReadonlySet<string>;
  /** The bindings of every declared action, then of each broken action. */
  entries: ShortcutActionBindings[];
}

interface DeclaredDefault {
  appId: string;
  actionId: string;
  key: string;
}

/**
 * Resolve manifest defaults and machine overrides into one table.
 * A default key stays with the app that owns it while that app declares it.
 * A free key goes to the first app, in registration order, that declares it.
 */
export function resolveBindingTable(input: BindingTableInput): BindingTable {
  const declared: DeclaredDefault[] = [];
  const actions: string[] = [];
  for (const app of input.apps) {
    for (const action of app.actions ?? []) {
      const actionId = `${app.id}/${action.id}`;
      actions.push(actionId);
      for (const text of action.defaultKeys ?? []) {
        const key = normalizeKeyboardKey(text);
        if (key) declared.push({ appId: app.id, actionId, key });
      }
    }
  }
  const available = declared.filter(
    ({ key }) => !isReservedKeyboardKey(key, input.reserved),
  );

  const owners = new Map<string, string>();
  for (const [key, appId] of input.owners) {
    if (available.some((entry) => entry.key === key && entry.appId === appId)) {
      owners.set(key, appId);
    }
  }
  for (const { key, appId } of available) {
    if (!owners.has(key)) owners.set(key, appId);
  }

  const defaults = new Map<string, string>();
  for (const { key, appId, actionId } of available) {
    const id = triggerId({ source: KEYBOARD_SOURCE, key });
    if (owners.get(key) === appId && !defaults.has(id)) {
      defaults.set(id, actionId);
    }
  }

  const triggers = new Map<
    string,
    { actionId: string; origin: ShortcutOrigin }
  >();
  for (const [id, actionId] of defaults) {
    triggers.set(id, { actionId, origin: "default" });
  }
  for (const [id, actionId] of input.overrides) {
    const trigger = parseTriggerId(id);
    if (
      trigger.source === KEYBOARD_SOURCE &&
      isReservedKeyboardKey(trigger.key, input.reserved)
    ) {
      continue;
    }
    if (actionId === null) triggers.delete(id);
    else triggers.set(id, { actionId, origin: "override" });
  }

  const actionSet = new Set(actions);
  const broken = [...triggers.values()]
    .map(({ actionId }) => actionId)
    .filter((actionId) => !actionSet.has(actionId))
    .sort();
  const entries = [...new Set([...sortActions(actions), ...broken])].map(
    (actionId): ShortcutActionBindings => ({
      actionId,
      broken: !actionSet.has(actionId),
      bindings: [...triggers]
        .filter(([, binding]) => binding.actionId === actionId)
        .map(([id, { origin }]) => ({ trigger: parseTriggerId(id), origin })),
      lostDefaults: declared
        .filter((entry) => entry.actionId === actionId)
        .flatMap(({ key }) => {
          const id = triggerId({ source: KEYBOARD_SOURCE, key });
          const boundTo = triggers.get(id)?.actionId;
          if (boundTo === actionId) return [];
          const reason = isReservedKeyboardKey(key, input.reserved)
            ? "reserved"
            : input.overrides.has(id)
              ? "overridden"
              : "taken";
          return [
            {
              trigger: parseTriggerId(id),
              reason,
              ...(boundTo !== undefined && { boundTo }),
            },
          ];
        }),
    }),
  );
  return { triggers, defaults, owners, actions: actionSet, entries };
}

/** Order actions like `action/list`: by app ID, then manifest order. */
function sortActions(actions: string[]): string[] {
  const appOf = (actionId: string) => actionId.slice(0, actionId.indexOf("/"));
  return actions
    .map((actionId, index) => ({ actionId, index }))
    .sort((left, right) => {
      const a = appOf(left.actionId);
      const b = appOf(right.actionId);
      return a < b ? -1 : a > b ? 1 : left.index - right.index;
    })
    .map(({ actionId }) => actionId);
}
