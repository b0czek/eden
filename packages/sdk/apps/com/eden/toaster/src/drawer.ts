/**
 * Notification drawer: a shell tray button with an unseen badge, and a panel
 * that lists the notification history that Eden keeps.
 *
 * The list mirrors Eden's history. Remove and clear ask Eden and wait for the
 * `history-changed` event to update the list.
 */

import * as eden from "@edenapp/client";
import type { NotificationHistoryEntry } from "@edenapp/types";
import { locale, t } from "./i18n";
import bellIcon from "./icons/bell.svg?raw";
import closeIcon from "./icons/x.svg?raw";
import { severityIcon } from "./severity-icon";
import { type UnseenBadge, unseenBadge } from "./unseen-badge";

const TRAY_ID = "notifications";

export interface Drawer {
  isOpen(): boolean;
  /** Subscribe before the toaster registers as the display provider. */
  subscribe(): Promise<void>;
  /** Load the history and show the tray button, after the registration. */
  start(): Promise<void>;
  /** Show the texts in the current system language. */
  updateLanguage(): void;
}

/** `onOpenChange` runs after the panel opens or closes. */
export function createDrawer(onOpenChange: (open: boolean) => void): Drawer {
  const panel = element("drawer");
  const list = element("drawer-list");
  const empty = element("drawer-empty");
  const errorNotice = element("drawer-error");
  const errorText = element("drawer-error-text");
  element("drawer-error-icon").innerHTML = severityIcon("danger");
  const title = element("drawer-title");
  const clearButton = element("drawer-clear") as HTMLButtonElement;
  const closeButton = element("drawer-close");
  closeButton.innerHTML = closeIcon;

  /** Eden's history; null until the first list or event arrives. */
  let entries: NotificationHistoryEntry[] | null = null;
  let loadFailed = false;
  /** An event carries the full list, so it is newer than a pending history(). */
  let changed = false;
  /** Timed-out entries that the user saw in the open panel. */
  let seen = new Set<string>();
  let open = false;
  let trayRegistered = false;
  let sentBadge: UnseenBadge | null = null;

  function setOpen(next: boolean): void {
    if (open === next) return;
    open = next;
    if (open) markAllSeen();
    else showError(null);
    // The history is unknown after a failed load; try again when the user looks.
    if (open && !entries && loadFailed) void loadHistory();
    panel.hidden = !open;
    document.body.classList.toggle("drawer-open", open);
    syncBadge();
    onOpenChange(open);
  }

  function markAllSeen(): void {
    for (const entry of entries ?? []) seen.add(entry.notification.id);
  }

  function applyHistory(next: NotificationHistoryEntry[]): void {
    entries = next;
    const ids = new Set(next.map((entry) => entry.notification.id));
    seen = new Set([...seen].filter((id) => ids.has(id)));
    if (open) markAllSeen();
    render();
    syncBadge();
  }

  function syncBadge(): void {
    if (!trayRegistered) return;
    const next = unseenBadge(entries ?? [], seen);
    if (
      sentBadge &&
      sentBadge.badge === next.badge &&
      (next.badge === 0 || sentBadge.badgeTone === next.badgeTone)
    ) {
      return;
    }
    sentBadge = next;
    void eden.tray.update(TRAY_ID, next).catch((error) => {
      console.error("Failed to update the notifications tray badge:", error);
      // Send it again on the next change.
      if (sentBadge === next) sentBadge = null;
    });
  }

  function showError(message: string | null): void {
    errorText.textContent = message ?? "";
    errorNotice.hidden = message === null;
  }

  function render(): void {
    const timeFormat = new Intl.DateTimeFormat(locale(), {
      timeStyle: "short",
    });
    list.replaceChildren(
      ...(entries ?? []).map((entry) => renderEntry(entry, timeFormat)),
    );
    empty.textContent = entries
      ? t("toaster.empty")
      : loadFailed
        ? t("toaster.loadFailed")
        : "";
    empty.hidden = entries ? entries.length > 0 : !loadFailed;
    clearButton.disabled = !entries?.length;
  }

  function renderEntry(
    { notification, endedAt }: NotificationHistoryEntry,
    timeFormat: Intl.DateTimeFormat,
  ): HTMLElement {
    const item = document.createElement("li");
    const type = notification.type ?? "info";
    item.className = "drawer-entry";

    const icon = document.createElement("span");
    icon.className = `drawer-entry-icon severity-icon severity-${type}`;
    icon.innerHTML = severityIcon(type);

    const content = document.createElement("div");
    content.className = "drawer-entry-content";
    const heading = document.createElement("div");
    heading.className = "drawer-entry-heading";
    const title = document.createElement("div");
    title.className = "drawer-entry-title";
    title.textContent = notification.title;
    const message = document.createElement("div");
    message.className = "drawer-entry-message";
    message.textContent = notification.message;
    const time = document.createElement("time");
    time.className = "drawer-entry-time";
    time.dateTime = new Date(endedAt).toISOString();
    time.textContent = timeFormat.format(endedAt);
    heading.append(title, time);
    content.append(heading, message);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className =
      "eden-btn eden-btn-ghost eden-btn-square drawer-entry-remove";
    remove.ariaLabel = t("toaster.remove", {
      title: notification.title,
    });
    remove.innerHTML = closeIcon;
    remove.addEventListener("click", () => {
      showError(null);
      eden.notification.historyRemove(notification.id).catch((error) => {
        console.error("Failed to remove a notification:", error);
        showError(t("toaster.removeFailed"));
      });
    });

    item.append(icon, content, remove);
    return item;
  }

  clearButton.addEventListener("click", () => {
    showError(null);
    eden.notification.historyClear().catch((error) => {
      console.error("Failed to clear the notifications:", error);
      showError(t("toaster.clearFailed"));
    });
  });
  closeButton.addEventListener("click", () => setOpen(false));
  // In the open drawer, the overlay covers the workspace; a tap on its empty
  // area is a tap outside the panel and the toasts.
  document.addEventListener("click", (event) => {
    if (
      open &&
      (event.target === document.body ||
        event.target === document.documentElement)
    ) {
      setOpen(false);
    }
  });

  async function subscribe(): Promise<void> {
    await eden.notification.subscribe("history-changed", ({ entries }) => {
      changed = true;
      applyHistory(entries);
    });
    await eden.tray.subscribe("clicked", ({ id }) => {
      if (id === TRAY_ID) setOpen(!open);
    });
  }

  async function loadHistory(): Promise<void> {
    try {
      const current = await eden.notification.history();
      if (!changed) applyHistory(current);
    } catch (error) {
      console.error("Failed to load the notification history:", error);
      if (!changed) {
        loadFailed = true;
        render();
      }
    }
  }

  function applyTexts(): void {
    const label = t("toaster.notifications");
    panel.ariaLabel = label;
    title.textContent = label;
    clearButton.textContent = t("toaster.clearAll");
    closeButton.ariaLabel = t("common.close");
    render();
  }

  function updateLanguage(): void {
    applyTexts();
    if (!trayRegistered) return;
    const label = t("toaster.notifications");
    void eden.tray.update(TRAY_ID, { label }).catch((error) => {
      console.error("Failed to update the notifications tray label:", error);
    });
  }

  async function start(): Promise<void> {
    applyTexts();
    await loadHistory();

    const badge = unseenBadge(entries ?? [], seen);
    await eden.tray.register(
      TRAY_ID,
      bellIcon,
      t("toaster.notifications"),
      badge,
    );
    trayRegistered = true;
    sentBadge = badge;
    // The history can change while the registration is pending.
    syncBadge();
  }

  return { isOpen: () => open, subscribe, start, updateLanguage };
}

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found;
}
