import { type Accessor, createEffect, createSignal, onCleanup } from "solid-js";

/** Delay before a loading indicator appears, so quick loads do not flash. */
export const INDICATOR_DELAY_MS = 300;

/** True after `when` has stayed true for `delay` milliseconds. */
export function useDelayed(
  when: Accessor<boolean>,
  delay = INDICATOR_DELAY_MS,
): Accessor<boolean> {
  const [delayed, setDelayed] = createSignal(false);
  createEffect(() => {
    if (!when()) {
      setDelayed(false);
      return;
    }
    const timer = window.setTimeout(() => setDelayed(true), delay);
    onCleanup(() => window.clearTimeout(timer));
  });
  return delayed;
}
