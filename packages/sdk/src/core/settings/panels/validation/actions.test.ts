import type {
  SettingsPanelActionDefinition,
  SettingsPanelActionInputSchema,
} from "@edenapp/types";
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

  it.each<[string | number, SettingsPanelActionInputSchema, string[]]>([
    ["", { type: "string", required: true }, []],
    ["id-7", { type: "string", pattern: "[0-9]" }, []],
    [
      "id",
      { type: "string", pattern: "[0-9]" },
      ["The value has an invalid format."],
    ],
    ["a", { type: "string", minLength: 2 }, ["Minimum length is 2."]],
    ["abc", { type: "string", maxLength: 2 }, ["Maximum length is 2."]],
    [
      "c",
      { type: "string", enum: ["a", "b"] },
      ["The value is not an allowed option."],
    ],
    [0, { type: "number", min: 1 }, ["Minimum value is 1."]],
    [11, { type: "number", max: 10 }, ["Maximum value is 10."]],
    ["7", { type: "number" }, ["Expected a number."]],
  ])("checks %j against an action schema %j", (value, schema, messages) => {
    expect(
      validatePanelActionInput(value, schema, "value").map(
        (failure) => failure.message,
      ),
    ).toEqual(messages);
  });
});
