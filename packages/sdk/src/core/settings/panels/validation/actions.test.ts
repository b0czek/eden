import type { SettingsPanelActionDefinition } from "@edenapp/types";
import {
  cloneAndValidatePanelActionInvocation,
  validatePanelActionInput,
} from "./actions";

describe("settings panel actions", () => {
  it("validates invocation channels independently with channel paths", () => {
    const action: SettingsPanelActionDefinition = {
      id: "button",
      params: {
        type: "object",
        required: true,
        properties: { deviceId: { type: "string", required: true } },
        additionalProperties: false,
      },
    };
    expect(
      cloneAndValidatePanelActionInvocation(
        { params: { deviceId: "one" } },
        action,
      ).failures,
    ).toEqual([]);
    expect(
      cloneAndValidatePanelActionInvocation(
        { params: { deviceId: 1 }, value: true },
        action,
      ).failures.map(({ path }) => path),
    ).toEqual(expect.arrayContaining(["params.deviceId", "value"]));
  });

  it("matches an action schema pattern against part of the value", () => {
    const schema = { type: "string", pattern: "[0-9]" } as const;
    expect(validatePanelActionInput("id-7", schema, "value")).toEqual([]);
    expect(
      validatePanelActionInput("id", schema, "value").map(
        ({ message }) => message,
      ),
    ).toEqual(["The value has an invalid format."]);
  });
});
