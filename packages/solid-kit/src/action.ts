import * as eden from "@edenapp/client";
import { type Accessor, createEffect, onCleanup } from "solid-js";

type MaybeAccessor<T> = T | Accessor<T>;

const read = <T>(value: MaybeAccessor<T>) =>
  typeof value === "function" ? (value as Accessor<T>)() : value;

export interface UseActionOptions {
  /** Whether a trigger can run the action now. Eden shows `reason` when it cannot. */
  available?: MaybeAccessor<boolean>;
  reason?: MaybeAccessor<string | undefined>;
}

/**
 * Handle one of the app's manifest actions while the owner lives.
 * Use the manifest action ID.
 */
export function useAction(
  id: string,
  handlers: eden.ActionHandlers,
  options: UseActionOptions = {},
): void {
  let disposed = false;
  let stop: (() => Promise<void>) | undefined;
  const fail = (error: unknown) =>
    console.error(`Failed to handle action ${id}:`, error);

  eden.action
    .handle(id, {
      pressed: () => handlers.pressed(),
      released: () => handlers.released?.(),
    })
    .then((stopHandling) => {
      if (disposed) void stopHandling().catch(fail);
      else stop = stopHandling;
    })
    .catch(fail);

  if (options.available !== undefined) {
    const { available, reason } = options;
    createEffect(() => {
      void eden.action
        .setAvailability(id, read(available), {
          reason: reason === undefined ? undefined : read(reason),
        })
        .catch(fail);
    });
  }

  onCleanup(() => {
    disposed = true;
    void stop?.().catch(fail);
    // Leave no stale reason behind for the next handler of the action.
    if (options.available !== undefined)
      void eden.action.setAvailability(id, true).catch(fail);
  });
}
