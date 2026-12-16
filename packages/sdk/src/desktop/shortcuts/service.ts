import { normalizeKeyboardKey } from "@edenapp/genesis";
import type {
  ShortcutActionBindings,
  ShortcutSetResult,
  ShortcutTrigger,
} from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";
import * as v from "valibot";
import { Packages } from "../../applications/packages/service";
import type { Event } from "../../core/events/event";
import { listen, scopedEvent } from "../../core/events/scoped";
import { EDEN_SETTINGS_APP_ID } from "../../core/settings/constants";
import type { SettingValueError } from "../../core/settings/errors";
import { Settings } from "../../core/settings/service";
import { log } from "../../platform/logging/logger";
import type {
  StorageReadFailure,
  StorageWriteFailure,
} from "../../platform/storage/errors";
import { RuntimeConfig } from "../../runtime/inputs";
import { Actions } from "../actions/service";
import { ShortcutActionNotFound, type ShortcutTriggerInvalid } from "./errors";
import {
  type BindingTable,
  type DefaultKeyOwners,
  resolveBindingTable,
  type ShortcutOverrides,
} from "./table";
import { canonicalTrigger, triggerId } from "./triggers";

const OVERRIDES_KEY = "shortcuts.overrides";
const OWNERS_KEY = "shortcuts.default-owners";

type StoreFailure = StorageWriteFailure | SettingValueError;
type EditFailure = StoreFailure | StorageReadFailure | ShortcutTriggerInvalid;

export interface ShortcutBindings {
  /** Read stored bindings. Until this completes, no trigger resolves. */
  initialize: () => Effect.Effect<void, StorageReadFailure>;
  /** The effective bindings of every action, then of each broken action. */
  list: () => Effect.Effect<ShortcutActionBindings[], StorageReadFailure>;
  /** Bind a trigger to an action. Without `replace`, a bound trigger is a conflict. */
  set: (
    trigger: ShortcutTrigger,
    actionId: string,
    replace?: boolean,
  ) => Effect.Effect<ShortcutSetResult, EditFailure | ShortcutActionNotFound>;
  /** Unbind a trigger. Returns false when it was not bound. */
  clear: (trigger: ShortcutTrigger) => Effect.Effect<boolean, EditFailure>;
  /** Remove the override of a trigger. Returns false when it had none. */
  reset: (trigger: ShortcutTrigger) => Effect.Effect<boolean, EditFailure>;
  /** The canonical form of a trigger, or undefined when it is malformed or reserved. */
  canonical: (trigger: ShortcutTrigger) => ShortcutTrigger | undefined;
  /** The canonical trigger and the action it runs now, if any. */
  resolve: (trigger: ShortcutTrigger) => {
    trigger: ShortcutTrigger;
    actionId: string | undefined;
  };
  /** Bindings changed. Read them again with `list`. */
  changed: Event<Record<string, never>>;
}

export const ShortcutBindings = Context.Service<
  "eden/ShortcutBindings",
  ShortcutBindings
>("eden/ShortcutBindings");

const storedMap = v.record(v.string(), v.nullable(v.string()));

function parseStored(
  key: string,
  raw: string | undefined,
): Map<string, string | null> {
  if (!raw) return new Map();
  try {
    return new Map(Object.entries(v.parse(storedMap, JSON.parse(raw))));
  } catch (error) {
    log.error(`Ignoring unreadable shortcut setting ${key}:`, error);
    return new Map();
  }
}

export const ShortcutBindingsLive = Layer.effect(
  ShortcutBindings,
  Effect.gen(function* () {
    const settings = yield* Settings;
    const actions = yield* Actions;
    const packages = yield* Packages;
    const config = yield* RuntimeConfig;
    const changed = yield* scopedEvent<Record<string, never>>();
    const writes = yield* Semaphore.make(1);
    const forkWrite = yield* FiberSet.makeRuntime<never, void, never>();

    const reserved = new Set<string>();
    for (const text of config.shortcuts?.reservedKeys ?? []) {
      const key = normalizeKeyboardKey(text);
      if (key) reserved.add(key);
      else log.warn(`Ignoring reserved shortcut key "${text}"`);
    }

    let loaded = false;
    let overrides: ShortcutOverrides = new Map();
    let owners: DefaultKeyOwners = new Map();
    let storedOwners = "{}";

    const persist = (key: string, map: ReadonlyMap<string, string | null>) =>
      settings.set(
        EDEN_SETTINGS_APP_ID,
        key,
        JSON.stringify(Object.fromEntries(map)),
      );

    /** Resolve the current table and keep default key owners stored. */
    function table(): BindingTable {
      const result = resolveBindingTable({
        apps: actions.declared(),
        overrides,
        owners,
        reserved,
      });
      owners = result.owners;
      const serialized = JSON.stringify(Object.fromEntries(owners));
      if (serialized !== storedOwners) {
        storedOwners = serialized;
        // Write the latest owners when the write runs, after earlier writes.
        forkWrite(
          writes
            .withPermits(1)(Effect.suspend(() => persist(OWNERS_KEY, owners)))
            .pipe(
              Effect.catch((error) =>
                Effect.sync(() =>
                  log.error("Failed to store shortcut default owners:", error),
                ),
              ),
            ),
        );
      }
      return result;
    }

    const initialize = yield* Effect.cached(
      Effect.gen(function* () {
        const [storedOverrides, storedOwnerMap] = yield* Effect.all([
          settings.get(EDEN_SETTINGS_APP_ID, OVERRIDES_KEY),
          settings.get(EDEN_SETTINGS_APP_ID, OWNERS_KEY),
        ]);
        overrides = parseStored(OVERRIDES_KEY, storedOverrides);
        const ownerEntries = parseStored(OWNERS_KEY, storedOwnerMap);
        owners = new Map(
          [...ownerEntries].filter(
            (entry): entry is [string, string] => entry[1] !== null,
          ),
        );
        storedOwners = JSON.stringify(Object.fromEntries(owners));
        loaded = true;
      }),
    );

    /**
     * Decide an edit against the current table, then store and publish the
     * new overrides when the decision changes them.
     */
    function edit<R, E = never>(
      input: ShortcutTrigger,
      decide: (
        current: BindingTable,
        trigger: ShortcutTrigger,
        next: Map<string, string | null>,
      ) => { result: R; write: boolean } | E,
    ): Effect.Effect<R, EditFailure | E> {
      return writes.withPermits(1)(
        Effect.gen(function* () {
          yield* initialize;
          const trigger = canonicalTrigger(input, reserved);
          if (trigger instanceof Error) return yield* Effect.fail(trigger);
          const next = new Map(overrides);
          const decision = decide(table(), trigger, next);
          if (decision instanceof Error) {
            return yield* Effect.fail(decision as E);
          }
          const { result, write } = decision as { result: R; write: boolean };
          if (write) {
            yield* persist(OVERRIDES_KEY, next);
            overrides = next;
            changed.emit({});
          }
          return result;
        }).pipe(Effect.uninterruptible),
      );
    }

    const clear = (input: ShortcutTrigger) =>
      edit<boolean>(input, (current, trigger, next) => {
        const id = triggerId(trigger);
        if (!current.triggers.has(id)) return { result: false, write: false };
        if (current.defaults.has(id)) next.set(id, null);
        else next.delete(id);
        return { result: true, write: true };
      });

    const reset = (input: ShortcutTrigger) =>
      edit<boolean>(input, (_current, trigger, next) => {
        const removed = next.delete(triggerId(trigger));
        return { result: removed, write: removed };
      });

    const set = (input: ShortcutTrigger, actionId: string, replace = false) =>
      edit<ShortcutSetResult, ShortcutActionNotFound>(
        input,
        (current, trigger, next) => {
          if (!current.actions.has(actionId)) {
            return new ShortcutActionNotFound({
              actionId,
              message: `No installed app declares the action ${actionId}`,
            });
          }
          const id = triggerId(trigger);
          const bound = current.triggers.get(id)?.actionId;
          if (bound !== undefined && bound !== actionId && !replace) {
            return {
              result: { status: "conflict", trigger, actionId: bound },
              write: false,
            };
          }
          if (current.defaults.get(id) === actionId) next.delete(id);
          else next.set(id, actionId);
          return {
            result: { status: "bound", trigger },
            write: bound !== actionId,
          };
        },
      );

    function resolve(input: ShortcutTrigger) {
      const trigger = canonicalTrigger(input, reserved);
      if (trigger instanceof Error || !loaded) {
        return { trigger: input, actionId: undefined };
      }
      return {
        trigger,
        actionId: table().triggers.get(triggerId(trigger))?.actionId,
      };
    }

    function canonical(input: ShortcutTrigger) {
      const trigger = canonicalTrigger(input, reserved);
      return trigger instanceof Error ? undefined : trigger;
    }

    yield* listen(packages.installed, () => changed.emit({}));
    yield* listen(packages.uninstalled, () => changed.emit({}));

    return {
      initialize: () => initialize,
      list: () => Effect.map(initialize, () => table().entries),
      set,
      clear,
      reset,
      canonical,
      resolve,
      changed,
    } satisfies ShortcutBindings;
  }),
);
