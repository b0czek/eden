import type {
  NotificationHistoryEntry,
  NotificationType,
} from "@edenapp/types";

export interface UnseenBadge {
  /** The number of unseen entries. 0 shows no badge. */
  badge: number;
  /** The highest severity among the unseen entries. */
  badgeTone: NotificationType;
}

const SEVERITY: Record<NotificationType, number> = {
  success: 0,
  info: 1,
  warning: 2,
  danger: 3,
};

/**
 * The tray badge for the history. An entry is unseen when it timed out and
 * its ID is not in `seen`; the user saw a dismissed entry when closing it.
 */
export function unseenBadge(
  entries: readonly NotificationHistoryEntry[],
  seen: ReadonlySet<string>,
): UnseenBadge {
  let badge = 0;
  let badgeTone: NotificationType = "info";
  for (const { notification, reason } of entries) {
    if (reason !== "timeout" || seen.has(notification.id)) continue;
    const type = notification.type ?? "info";
    if (badge === 0 || SEVERITY[type] > SEVERITY[badgeTone]) badgeTone = type;
    badge++;
  }
  return { badge, badgeTone };
}
