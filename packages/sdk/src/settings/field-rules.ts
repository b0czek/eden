/**
 * Field rule checks shared by the settings panel service and the Settings app.
 *
 * Both bundles import this module, so it must stay pure: no Effect, DOM,
 * Node, or IPC imports. Each consumer maps an issue code to its own message.
 */

export interface SettingsFieldRules {
  /** A value must be entered. An empty string counts as no value. */
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  /**
   * Must match a text value. Each consumer compiles its own pattern meaning,
   * such as a partial match or a match of the whole value.
   */
  pattern?: RegExp;
  min?: number;
  max?: number;
  /** Numbers must be a multiple of `step` above `min`, or above 0 without `min`. */
  step?: number;
  /** The value must equal one of these values. */
  choice?: readonly (string | number)[];
}

export type SettingsFieldIssue =
  | { code: "number" }
  | { code: "required" }
  | { code: "minLength"; limit: number }
  | { code: "maxLength"; limit: number }
  | { code: "pattern" }
  | { code: "min"; limit: number }
  | { code: "max"; limit: number }
  | { code: "step"; step: number; base: number }
  | { code: "choice" };

const isMultiple = (value: number, base: number, step: number): boolean => {
  const steps = (value - base) / step;
  return (
    Math.abs(steps - Math.round(steps)) <= 1e-9 * Math.max(1, Math.abs(steps))
  );
};

/**
 * Returns the first rule that `value` breaks, or `undefined` when it satisfies
 * every rule. Text rules apply to strings and number rules to numbers.
 */
export function checkSettingsFieldValue(
  value: unknown,
  rules: SettingsFieldRules | undefined,
): SettingsFieldIssue | undefined {
  // A number field whose text is not a number, under any rules.
  if (typeof value === "number" && !Number.isFinite(value))
    return { code: "number" };
  if (!rules) return undefined;
  if (value === undefined || value === null)
    return rules.required ? { code: "required" } : undefined;
  if (value === "" && rules.required) return { code: "required" };
  if (typeof value === "string") {
    if (rules.minLength !== undefined && value.length < rules.minLength)
      return { code: "minLength", limit: rules.minLength };
    if (rules.maxLength !== undefined && value.length > rules.maxLength)
      return { code: "maxLength", limit: rules.maxLength };
    if (rules.pattern !== undefined && !rules.pattern.test(value))
      return { code: "pattern" };
  }
  if (typeof value === "number") {
    if (rules.min !== undefined && value < rules.min)
      return { code: "min", limit: rules.min };
    if (rules.max !== undefined && value > rules.max)
      return { code: "max", limit: rules.max };
    const base = rules.min ?? 0;
    if (rules.step !== undefined && !isMultiple(value, base, rules.step))
      return { code: "step", step: rules.step, base };
  }
  if (
    rules.choice !== undefined &&
    (typeof value === "string" || typeof value === "number") &&
    !rules.choice.includes(value)
  )
    return { code: "choice" };
  return undefined;
}
