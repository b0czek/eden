import {
  checkSettingsFieldValue,
  type SettingsFieldIssue,
  type SettingsFieldRules,
} from "./field-rules";

describe("settings field rules", () => {
  it.each<
    [unknown, SettingsFieldRules | undefined, SettingsFieldIssue | undefined]
  >([
    [Number.NaN, undefined, { code: "number" }],
    [Number.NaN, { min: 0 }, { code: "number" }],
    [undefined, { required: true }, { code: "required" }],
    [null, { required: true }, { code: "required" }],
    ["", { required: true }, { code: "required" }],
    [undefined, { minLength: 2, min: 1 }, undefined],
    ["", { minLength: 2 }, { code: "minLength", limit: 2 }],
    ["abcd", { maxLength: 3 }, { code: "maxLength", limit: 3 }],
    ["abc", { minLength: 3, maxLength: 3 }, undefined],
    ["ABC", { pattern: "^[a-z]+$" }, { code: "pattern" }],
    ["abc", { pattern: "^[a-z]+$" }, undefined],
    ["x1", { pattern: "[0-9]" }, undefined],
    [-1, { min: 0 }, { code: "min", limit: 0 }],
    [11, { max: 10 }, { code: "max", limit: 10 }],
    [0.3, { step: 0.1 }, undefined],
    [0.25, { step: 0.1 }, { code: "step", step: 0.1, base: 0 }],
    [7, { min: 2, step: 5 }, undefined],
    [5, { min: 2, step: 5 }, { code: "step", step: 5, base: 2 }],
    ["c", { choice: ["a", "b"] }, { code: "choice" }],
    [2, { choice: [1, 2] }, undefined],
    ["12", { min: 20, step: 7 }, undefined],
    [12, { minLength: 5, pattern: "^x$" }, undefined],
  ])("checks %j against %j", (value, rules, issue) => {
    expect(checkSettingsFieldValue(value, rules)).toEqual(issue);
  });
});
