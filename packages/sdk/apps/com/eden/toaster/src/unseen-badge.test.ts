import type {
  NotificationHistoryEntry,
  NotificationType,
} from "@edenapp/types";
import { describe, expect, it } from "vitest";
import { unseenBadge } from "./unseen-badge";

function entry(
  id: string,
  reason: NotificationHistoryEntry["reason"],
  type?: NotificationType,
): NotificationHistoryEntry {
  return {
    notification: { id, title: id, message: "", createdAt: 0, type },
    reason,
    endedAt: 0,
  };
}

describe("unseenBadge", () => {
  it("counts only timed-out entries that are not seen", () => {
    const entries = [
      entry("a", "timeout", "warning"),
      entry("b", "dismissed", "danger"),
      entry("c", "timeout", "info"),
      entry("d", "timeout", "danger"),
    ];
    expect(unseenBadge(entries, new Set(["d"]))).toEqual({
      badge: 2,
      badgeTone: "warning",
    });
  });

  it("takes the highest severity: danger, warning, info, success", () => {
    const tone = (...types: NotificationType[]) =>
      unseenBadge(
        types.map((type, i) => entry(String(i), "timeout", type)),
        new Set(),
      ).badgeTone;
    expect(tone("success", "danger", "warning")).toBe("danger");
    expect(tone("info", "warning", "success")).toBe("warning");
    expect(tone("success", "info")).toBe("info");
    expect(tone("success")).toBe("success");
  });

  it("treats an entry without a type as info", () => {
    expect(unseenBadge([entry("a", "timeout")], new Set()).badgeTone).toBe(
      "info",
    );
  });

  it("shows no badge when every entry is seen or dismissed", () => {
    const entries = [entry("a", "timeout", "danger"), entry("b", "dismissed")];
    expect(unseenBadge(entries, new Set(["a"])).badge).toBe(0);
  });
});
