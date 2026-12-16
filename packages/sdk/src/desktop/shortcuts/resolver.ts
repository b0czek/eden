import type { ShortcutTrigger } from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { ShortcutBindings } from "./service";

/** A press or release that Eden delivers to an action. */
export interface ShortcutSignal {
  type: "pressed" | "released";
  actionId: string;
  trigger: ShortcutTrigger;
}

/**
 * Turns input from sources into action signals. Every pressed signal gets
 * exactly one released signal, for the same action, even when the binding
 * changes while the key is down. Each method returns its signals in delivery
 * order; an empty list means no action receives the input.
 */
export interface ShortcutResolver {
  /** Start a source. Keys held from an earlier registration are released. */
  registerSource: (source: string) => ShortcutSignal[];
  /** Stop a source and release its held keys. */
  unregisterSource: (source: string) => ShortcutSignal[];
  /** Release every held key of a source, as when Eden loses keyboard focus. */
  releaseAll: (source: string) => ShortcutSignal[];
  /**
   * Resolve a key press. A key that is already down is released first.
   * The pressed signal, if any, comes last.
   */
  press: (source: string, key: string) => ShortcutSignal[];
  /** Resolve a key release to the action that received the press. */
  release: (source: string, key: string) => ShortcutSignal[];
}

export const ShortcutResolver = Context.Service<
  "eden/ShortcutResolver",
  ShortcutResolver
>("eden/ShortcutResolver");

/** Pair presses and releases over a binding lookup. */
export function createShortcutResolver(
  resolve: (trigger: ShortcutTrigger) => {
    trigger: ShortcutTrigger;
    actionId: string | undefined;
  },
): ShortcutResolver {
  const held = new Map<string, Map<string, ShortcutSignal>>();

  function releaseAll(source: string): ShortcutSignal[] {
    const keys = held.get(source);
    if (!keys) return [];
    const releases = [...keys.values()];
    keys.clear();
    return releases;
  }

  function release(source: string, key: string): ShortcutSignal[] {
    const keys = held.get(source);
    const { trigger } = resolve({ source, key });
    const pressed = keys?.get(trigger.key);
    if (!keys || !pressed) return [];
    keys.delete(trigger.key);
    return [pressed];
  }

  function press(source: string, key: string): ShortcutSignal[] {
    const keys = held.get(source);
    if (!keys) return [];
    const { trigger, actionId } = resolve({ source, key });
    const signals = release(source, trigger.key);
    if (actionId !== undefined) {
      keys.set(trigger.key, { type: "released", actionId, trigger });
      signals.push({ type: "pressed", actionId, trigger });
    }
    return signals;
  }

  return {
    registerSource: (source) => {
      const releases = releaseAll(source);
      held.set(source, new Map());
      return releases;
    },
    unregisterSource: (source) => {
      const releases = releaseAll(source);
      held.delete(source);
      return releases;
    },
    releaseAll,
    press,
    release,
  };
}

export const ShortcutResolverLive = Layer.effect(
  ShortcutResolver,
  Effect.gen(function* () {
    return createShortcutResolver((yield* ShortcutBindings).resolve);
  }),
);
