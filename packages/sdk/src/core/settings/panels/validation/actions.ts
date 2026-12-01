import type {
  SettingsPanelActionDefinition,
  SettingsPanelActionFailureData,
  SettingsPanelActionInputSchema,
  SettingsPanelActionInvocation,
  SettingsPanelValue,
} from "@edenapp/types";
import * as v from "valibot";
import {
  checkSettingsFieldValue,
  type SettingsFieldIssue,
  type SettingsFieldRules,
} from "../../../../settings/field-rules";
import { cloneRendererValue } from "../serialization";
import { issuePath, jsonValue, localized } from "./primitives";

export interface ValidationFailure {
  path: string;
  message: string;
}

const invocationSchema = v.strictObject({
  params: v.optional(v.record(v.string(), jsonValue)),
  value: v.optional(jsonValue),
  fields: v.optional(v.record(v.string(), jsonValue)),
});

const issueMessage = (issue: SettingsFieldIssue): string => {
  switch (issue.code) {
    case "number":
      return "Expected a number.";
    case "required":
      return "This value is required.";
    case "minLength":
      return `Minimum length is ${issue.limit}.`;
    case "maxLength":
      return `Maximum length is ${issue.limit}.`;
    case "pattern":
      return "The value has an invalid format.";
    case "min":
      return `Minimum value is ${issue.limit}.`;
    case "max":
      return `Maximum value is ${issue.limit}.`;
    case "step":
      return `The value must be a multiple of ${issue.step}.`;
    case "choice":
      return "The value is not an allowed option.";
  }
};

const ruleFailures = (
  value: string | number,
  path: string,
  rules: SettingsFieldRules,
): ValidationFailure[] => {
  const issue = checkSettingsFieldValue(value, rules);
  return issue ? [{ path, message: issueMessage(issue) }] : [];
};

export function validatePanelActionInput(
  value: SettingsPanelValue | undefined,
  schema: SettingsPanelActionInputSchema | undefined,
  path: string,
): ValidationFailure[] {
  if (!schema)
    return value === undefined
      ? []
      : [{ path, message: "This action does not accept this member." }];
  if (value === undefined || value === null)
    return schema.required
      ? [{ path, message: issueMessage({ code: "required" }) }]
      : [];
  if (schema.type === "any") return [];
  if (schema.type === "string") {
    if (typeof value !== "string") return [{ path, message: "Expected text." }];
    return ruleFailures(value, path, {
      minLength: schema.minLength,
      maxLength: schema.maxLength,
      pattern: schema.pattern || undefined,
      choice: schema.enum,
    });
  }
  if (schema.type === "number") {
    if (typeof value !== "number" || !Number.isFinite(value))
      return [{ path, message: "Expected a number." }];
    return ruleFailures(value, path, {
      min: schema.min,
      max: schema.max,
      choice: schema.enum,
    });
  }
  if (schema.type === "boolean")
    return typeof value === "boolean"
      ? []
      : [{ path, message: "Expected true or false." }];
  if (schema.type === "array") {
    if (!Array.isArray(value)) return [{ path, message: "Expected a list." }];
    return schema.items
      ? value.flatMap((item, index) =>
          validatePanelActionInput(item, schema.items, `${path}.${index}`),
        )
      : [];
  }
  if (typeof value !== "object" || Array.isArray(value) || value === null)
    return [{ path, message: "Expected an object." }];
  const failures: ValidationFailure[] = [];
  const properties = schema.properties ?? {};
  for (const [key, child] of Object.entries(properties))
    failures.push(
      ...validatePanelActionInput(value[key], child, `${path}.${key}`),
    );
  if (schema.additionalProperties === false)
    for (const key of Object.keys(value))
      if (!(key in properties))
        failures.push({
          path: `${path}.${key}`,
          message: "This field is not allowed.",
        });
  return failures;
}

export function cloneAndValidatePanelActionInvocation(
  invocation: SettingsPanelActionInvocation,
  definition: SettingsPanelActionDefinition,
): {
  invocation: SettingsPanelActionInvocation;
  failures: ValidationFailure[];
} {
  let cloned: SettingsPanelActionInvocation;
  try {
    cloned = cloneRendererValue(invocation);
  } catch {
    return {
      invocation: {},
      failures: [
        { path: "invocation", message: "This invocation is invalid." },
      ],
    };
  }
  const parsed = v.safeParse(invocationSchema, cloned);
  if (!parsed.success) {
    const path = issuePath(parsed.issues) ?? "invocation";
    return {
      invocation: cloned,
      failures: [{ path, message: "This invocation is invalid." }],
    };
  }
  return {
    invocation: cloned,
    failures: [
      ...validatePanelActionInput(cloned.params, definition.params, "params"),
      ...validatePanelActionInput(cloned.value, definition.value, "value"),
      ...validatePanelActionInput(cloned.fields, definition.fields, "fields"),
    ],
  };
}

const failureSchema = v.strictObject({
  outcome: v.picklist(["rejected", "failed", "unknown"]),
  title: localized,
  detail: v.optional(localized),
  fields: v.optional(v.record(v.string(), localized)),
});

/**
 * Copies the data of a handler's `SettingsPanelActionFailure` for the
 * renderer, or returns `undefined` when the data is not valid.
 */
export function cloneAndValidateActionFailure(
  failure: SettingsPanelActionFailureData,
): SettingsPanelActionFailureData | undefined {
  try {
    const cloned = cloneRendererValue({
      outcome: failure.outcome,
      title: failure.title,
      detail: failure.detail,
      fields: failure.fields,
    });
    return v.safeParse(failureSchema, cloned).success ? cloned : undefined;
  } catch {
    return undefined;
  }
}
