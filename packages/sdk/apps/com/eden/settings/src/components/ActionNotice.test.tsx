import type { SettingsPanelActionOutcome } from "@edenapp/types";
import { render } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import ActionNotice from "./ActionNotice";

describe("action notice", () => {
  it.each<[SettingsPanelActionOutcome, string]>([
    ["failed", "eden-notice-danger"],
    ["rejected", "eden-notice-warning"],
    ["unknown", "eden-notice-warning"],
  ])("shows a %s action with the %s tone", (outcome, tone) => {
    const view = render(() => (
      <ActionNotice
        error={{
          code: "action_failed",
          message: "The settings operation failed.",
          failure: { outcome, title: "Not saved" },
        }}
      />
    ));
    expect(view.getByRole("alert").classList.contains(tone)).toBe(true);
    view.unmount();
  });
});
