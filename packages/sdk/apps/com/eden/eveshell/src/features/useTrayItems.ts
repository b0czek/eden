import * as eden from "@edenapp/client";
import type { TrayItem } from "@edenapp/types";
import { createSignal, onCleanup, onMount } from "solid-js";

/** Mirror the tray items that apps register, and report taps to their owners. */
export function useTrayItems() {
  const [items, setItems] = createSignal<TrayItem[]>([]);

  onMount(() => {
    let active = true;
    // Each change carries the full list, so it is newer than a pending list().
    let changed = false;
    const handleChanged = (event: { items: TrayItem[] }) => {
      changed = true;
      setItems(event.items);
    };
    onCleanup(() => {
      active = false;
      eden.tray.unsubscribe("changed", handleChanged);
    });
    (async () => {
      try {
        await eden.tray.subscribe("changed", handleChanged);
        const current = await eden.tray.list();
        if (active && !changed) setItems(current);
      } catch (error) {
        console.error("Failed to load tray items:", error);
      }
    })();
  });

  const click = async (item: TrayItem) => {
    try {
      await eden.tray.click(item.appId, item.id);
    } catch (error) {
      console.error("Failed to report tray item tap:", error);
    }
  };

  return { items, click };
}
