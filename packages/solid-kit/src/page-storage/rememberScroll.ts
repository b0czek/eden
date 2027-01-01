import { createEffect, on, onCleanup, untrack } from "solid-js";
import {
  type PageStorageId,
  type PageStorageKey,
  usePageStorageEntry,
} from "./PageStorage.js";

export interface RememberScrollOptions {
  /**
   * The identity of the current row, or `undefined` when there is none. The
   * list then opens at the row marked with `aria-current` or `aria-selected`,
   * unless a position was saved while the same row was current.
   */
  current?: () => PageStorageId | undefined;
}

interface SavedScroll {
  top: number;
  current?: PageStorageId;
}

const CURRENT_ROW =
  '[aria-current]:not([aria-current="false"]), [aria-selected="true"]';
const USER_INPUT = ["pointerdown", "wheel", "keydown", "input"] as const;

/** Whether the current row is another one than when the position was saved. */
const currentChanged = (
  saved: SavedScroll | undefined,
  current: PageStorageId | undefined,
) => current !== undefined && saved?.current !== current;

/** Moves at once, also when the list's CSS asks for smooth scrolling. */
const scrollTo = (list: HTMLElement, top: number) =>
  list.scrollTo({ top, behavior: "instant" });

/** The scroll position that keeps a visible row still and centres a hidden one. */
const topShowing = (list: HTMLElement, row: Element, top: number) => {
  const rowBox = row.getBoundingClientRect();
  const start =
    rowBox.top -
    list.getBoundingClientRect().top -
    list.clientTop +
    list.scrollTop;
  const end = start + rowBox.height;
  return start >= top && end <= top + list.clientHeight
    ? top
    : (start + end - list.clientHeight) / 2;
};

/**
 * Returns a `ref` for a vertical scroll container. It restores the position
 * saved under `key` when the list appears, and records it as the user scrolls.
 */
export function rememberScroll(
  key: PageStorageKey,
  options: RememberScrollOptions = {},
): (element: HTMLElement) => void {
  const { bucket, fullKey } = usePageStorageEntry("scroll", key);

  const attach = (list: HTMLElement, entryKey: string) => {
    const saved = bucket.read(entryKey) as SavedScroll | undefined;
    let current = untrack(() => options.current?.());
    /** Ends the wait for content; set while the list is not in place yet. */
    let stopWaiting: (() => void) | undefined;
    /** Where the last placement left the list. */
    let placedTop: number | undefined;

    bucket.claim(entryKey);

    const maxScrollTop = () => list.scrollHeight - list.clientHeight;
    /** Whether something else scrolled the list, and not only shorter content. */
    const movedAway = () =>
      placedTop !== undefined &&
      Math.abs(list.scrollTop - Math.min(placedTop, maxScrollTop())) > 1;

    const place = () => {
      if (!stopWaiting || list.clientHeight === 0) return;
      // Rows can change before the scroll event that explains why.
      if (movedAway()) return stopWaiting();
      const savedTop = saved?.top ?? 0;
      const row = currentChanged(saved, current)
        ? list.querySelector(CURRENT_ROW)
        : undefined;
      if (row) scrollTo(list, topShowing(list, row, savedTop));
      // Content that is still too short shows its end until more arrives.
      else if (saved) scrollTo(list, savedTop);
      placedTop = list.scrollTop;
      const missingRow = options.current && current === undefined;
      if (
        row ||
        (row === undefined && !missingRow && maxScrollTop() >= savedTop - 1)
      )
        stopWaiting();
    };

    const handleScroll = () => {
      // A hidden list, or one without its rows, has no position to record.
      if (list.clientHeight === 0 || maxScrollTop() <= 0) return;
      if (stopWaiting) {
        if (!movedAway()) return;
        stopWaiting();
      }
      bucket.write(entryKey, { top: list.scrollTop, current });
    };
    list.addEventListener("scroll", handleScroll, { passive: true });

    if (saved || options.current) {
      // Both observers report before the browser paints, so the list does not
      // flash at the top. The first resize report comes when it is laid out.
      const resize = new ResizeObserver(place);
      const content = new MutationObserver(place);
      const stop = () => {
        stopWaiting = undefined;
        resize.disconnect();
        content.disconnect();
        for (const type of USER_INPUT)
          document.removeEventListener(type, stop, true);
      };
      stopWaiting = stop;
      resize.observe(list);
      content.observe(list, { childList: true, subtree: true });
      for (const type of USER_INPUT)
        document.addEventListener(type, stop, { capture: true, passive: true });
    }

    createEffect(
      on(
        () => options.current?.(),
        (next) => {
          current = next;
          place();
        },
        { defer: true },
      ),
    );

    onCleanup(() => {
      list.removeEventListener("scroll", handleScroll);
      if (stopWaiting) return stopWaiting();
      // The user saw the row that is current now, so it did not change since.
      const last = bucket.read(entryKey) as SavedScroll | undefined;
      if (last && last.current !== current)
        bucket.write(entryKey, { ...last, current });
    });
  };

  return (list) =>
    createEffect(
      on(fullKey, (entryKey, previousKey) => {
        // Another key is another list: start it from the top.
        if (previousKey !== undefined) scrollTo(list, 0);
        attach(list, entryKey);
      }),
    );
}

/**
 * The position `rememberScroll` restores for the same key and options, for a
 * virtualized list that needs its offset before it has rows. `undefined` when
 * nothing was saved or the current row changed since.
 */
export function savedScrollTop(
  key: PageStorageKey,
  options: RememberScrollOptions = {},
): number | undefined {
  const { bucket, fullKey } = usePageStorageEntry("scroll", key);
  return untrack(() => {
    const saved = bucket.read(fullKey()) as SavedScroll | undefined;
    return currentChanged(saved, options.current?.()) ? undefined : saved?.top;
  });
}
