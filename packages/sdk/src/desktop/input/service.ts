import type {
  InputSource,
  InputSourceKey,
  InputSourceRegistration,
} from "@edenapp/types";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { Event } from "../../core/events/event";
import { listen, scopedEvent } from "../../core/events/scoped";
import {
  type RuntimeContext,
  RuntimeContexts,
} from "../../core/execution/runtime-contexts";
import { Notifications } from "../notification/service";
import { ShortcutCapture } from "../shortcuts/capture";
import { ShortcutDispatcher } from "../shortcuts/dispatcher";
import { ShortcutResolver } from "../shortcuts/resolver";
import { isSourceSegment, TRIGGER_PART_LIMIT } from "../shortcuts/triggers";
import { InputSourceRejected } from "./errors";

/** Eden tells the user about an unbound key at most once in this time. */
export const UNBOUND_NOTICE_WINDOW_MS = 10_000;

export interface InputSourceCaller {
  appId?: string;
}

export type InputEdge = "press" | "release";

export interface InputSources {
  /** Start a source, or replace the caller's source with the same ID. */
  register: (
    input: InputSourceRegistration,
    caller: InputSourceCaller,
  ) => Effect.Effect<{ source: string }, InputSourceRejected>;
  /** Feed a key edge of the caller's source to the shortcut resolver. */
  report: (
    source: string,
    key: string,
    edge: InputEdge,
    caller: InputSourceCaller,
  ) => Effect.Effect<{ success: true }, InputSourceRejected>;
  /** Known sources ordered by ID, online or not. */
  list: () => InputSource[];
  /** Whether a trigger source has a running owner. The keyboard is always online. */
  isOnline: (source: string) => boolean;
  /** A source started, changed its keys, or went offline. */
  changed: Event<Record<string, never>>;
}

export const InputSources = Context.Service<"eden/InputSources", InputSources>(
  "eden/InputSources",
);

interface Entry {
  appId: string;
  context: RuntimeContext;
  label: string;
  keys: Map<string, InputSourceKey>;
  online: boolean;
}

function copyKey({ id, label, iconPath, rect }: InputSourceKey) {
  const key: InputSourceKey = { id, label };
  if (iconPath !== undefined) key.iconPath = iconPath;
  if (rect) key.rect = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  return key;
}

export const InputSourcesLive = Layer.effect(
  InputSources,
  Effect.gen(function* () {
    const contexts = yield* RuntimeContexts;
    const resolver = yield* ShortcutResolver;
    const dispatcher = yield* ShortcutDispatcher;
    const capture = yield* ShortcutCapture;
    const notifications = yield* Notifications;
    const clock = yield* Clock.Clock;
    const changed = yield* scopedEvent<Record<string, never>>();
    // Sources stay known after their owner stops, so the user can see them.
    const sources = new Map<string, Entry>();
    const noticed = new Map<string, number>();

    const reject = (
      reason: InputSourceRejected["reason"],
      message: string,
      source?: string,
    ) => Effect.fail(new InputSourceRejected({ reason, source, message }));

    const register = (
      input: InputSourceRegistration,
      caller: InputSourceCaller,
    ) =>
      Effect.gen(function* () {
        const { appId } = caller;
        if (!appId) return yield* reject("caller", "Only apps have sources");
        if (!isSourceSegment(appId))
          return yield* reject(
            "caller",
            `The app ID ${appId} cannot name an input source`,
          );
        // The context exists from the start of a launch, so a starting app can register.
        const context = contexts.get(appId);
        if (!context)
          return yield* reject("not-running", `App ${appId} is not running`);
        const id = `${appId}/${input.id}`;
        // A longer source ID registers but could never be bound.
        if (id.length > TRIGGER_PART_LIMIT)
          return yield* reject(
            "source-too-long",
            `The source ID ${id} is longer than ${TRIGGER_PART_LIMIT} characters`,
            id,
          );
        const keys = new Map<string, InputSourceKey>();
        for (const key of input.keys) {
          if (keys.has(key.id))
            return yield* reject(
              "duplicate-key",
              `Key ${key.id} is listed more than once`,
              id,
            );
          keys.set(key.id, copyKey(key));
        }
        sources.set(id, {
          appId,
          context,
          label: input.label,
          keys,
          online: true,
        });
        dispatcher.dispatch(resolver.registerSource(id));
        changed.emit({});
        return { source: id };
      });

    const notifyUnbound = (source: string, entry: Entry, key: string) =>
      Effect.suspend(() => {
        const id = `${source}/${key}`;
        const now = clock.currentTimeMillisUnsafe();
        const last = noticed.get(id);
        if (last !== undefined && now - last < UNBOUND_NOTICE_WINDOW_MS)
          return Effect.void;
        noticed.set(id, now);
        const label = entry.keys.get(key)?.label ?? key;
        return notifications
          .pushNotification(
            "Key not bound",
            `${entry.label}: ${label} does not run an action.`,
          )
          .pipe(Effect.ignore);
      });

    const report = (
      source: string,
      key: string,
      edge: InputEdge,
      caller: InputSourceCaller,
    ) =>
      Effect.gen(function* () {
        const entry = sources.get(source);
        if (!entry || entry.appId !== caller.appId)
          return yield* reject(
            "unknown-source",
            `The caller has no source ${source}`,
            source,
          );
        if (!entry.online)
          return yield* reject(
            "not-running",
            `Source ${source} is offline`,
            source,
          );
        if (!entry.keys.has(key))
          return yield* reject(
            "unknown-key",
            `Source ${source} has no key ${key}`,
            source,
          );
        if (edge === "release") {
          dispatcher.dispatch(resolver.release(source, key));
          return { success: true as const };
        }
        // A press that a capture takes runs no action.
        if (capture.offer({ source, key })) return { success: true as const };
        const signals = resolver.press(source, key);
        dispatcher.dispatch(signals);
        if (!signals.some((signal) => signal.type === "pressed"))
          yield* notifyUnbound(source, entry, key);
        return { success: true as const };
      });

    function list(): InputSource[] {
      return [...sources.keys()].sort().map((id) => {
        const entry = sources.get(id) as Entry;
        return {
          id,
          appId: entry.appId,
          label: entry.label,
          keys: [...entry.keys.values()].map(copyKey),
          online: entry.online,
        };
      });
    }

    const isOnline = (source: string) =>
      !source.includes("/") || sources.get(source)?.online === true;

    // A source is online while its owner's runtime context lives.
    yield* listen(contexts.unregistered, ({ appId, context }) => {
      let ended = false;
      for (const [id, entry] of sources) {
        if (entry.appId !== appId || entry.context !== context) continue;
        entry.online = false;
        ended = true;
        dispatcher.dispatch(resolver.unregisterSource(id));
      }
      if (ended) changed.emit({});
    });

    return {
      register,
      report,
      list,
      isOnline,
      changed,
    } satisfies InputSources;
  }),
);
