import type {
  SettingsPanelActionOutcome,
  SettingsPanelError,
} from "@edenapp/types";
import { describe, expect, it } from "vitest";
import {
  type FailureDisplay,
  needsFailureNotice,
  panelShowsFailure,
  placedFieldIssues,
} from "./actionFailure";

const failure = (
  outcome: SettingsPanelActionOutcome,
  fields?: Record<string, string>,
): SettingsPanelError => ({
  code: "action_failed",
  message: "The settings operation failed.",
  failure: { outcome, title: "Not saved", fields },
});
const shown = () => true;
const input: FailureDisplay = { fields: ["value"], shown };
const dialog: FailureDisplay = {
  fields: ["name", "note"],
  notice: true,
  shown,
};
const gone = (display: FailureDisplay): FailureDisplay => ({
  ...display,
  shown: () => false,
});

describe("action failure display", () => {
  it("places field texts only when the node shows every named field", () => {
    expect(
      placedFieldIssues(failure("failed", { value: "Too long" }), input),
    ).toEqual({ value: "Too long" });
    expect(
      placedFieldIssues(failure("failed", { value: "x", other: "y" }), input),
    ).toBeUndefined();
    expect(placedFieldIssues(failure("failed"), input)).toBeUndefined();
    expect(
      placedFieldIssues(failure("failed", { value: "x" }), undefined),
    ).toBeUndefined();
  });

  it.each<[string, SettingsPanelError, FailureDisplay | undefined, boolean]>([
    ["placed field texts", failure("failed", { value: "x" }), input, false],
    ["a failure without field texts", failure("failed"), input, true],
    [
      "field texts the node does not show",
      failure("rejected", { other: "x" }),
      input,
      true,
    ],
    [
      "an unknown outcome, even with placed field texts",
      failure("unknown", { value: "x" }),
      input,
      true,
    ],
    [
      "a plain error",
      { code: "action_failed", message: "Failed" },
      input,
      true,
    ],
  ])("says whether %s need a notice", (_case, error, display, expected) => {
    expect(needsFailureNotice(error, display)).toBe(expected);
  });

  it("leaves the notice to a node that shows it itself", () => {
    expect(panelShowsFailure(failure("unknown", { name: "x" }), dialog)).toBe(
      false,
    );
    expect(panelShowsFailure(failure("unknown", { value: "x" }), input)).toBe(
      true,
    );
    expect(panelShowsFailure(undefined, input)).toBe(false);
  });

  it("shows the whole failure on the panel when the node that ran it is gone", () => {
    expect(
      panelShowsFailure(failure("failed", { name: "x" }), gone(dialog)),
    ).toBe(true);
    expect(
      panelShowsFailure(failure("failed", { value: "x" }), gone(input)),
    ).toBe(true);
  });
});
