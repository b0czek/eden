import type { SettingsPanelLocalizedText } from "@edenapp/types";
import * as Data from "effect/Data";

/** Registration and registration-handle checks reject synchronously. */
export class SettingsPanelRegistrationError extends Data.TaggedError(
  "SettingsPanelRegistrationError",
)<{
  readonly panelId: string;
  readonly message: string;
}> {}

export class SettingsPanelValidationError extends Data.TaggedError(
  "SettingsPanelValidationError",
)<{
  readonly message: string;
}> {}

export class SettingsPanelViewValidationError extends Data.TaggedError(
  "SettingsPanelViewValidationError",
)<{
  readonly path: string;
}> {
  override get message() {
    return `Invalid settings panel view at ${this.path}`;
  }
}

/**
 * Fails a settings panel action with text for the operator. Settings shows
 * `notice`, and `detail` under it, in the action's failure notice. Other
 * failures show only a generic notice.
 */
export class SettingsPanelActionFailure extends Data.TaggedError(
  "SettingsPanelActionFailure",
)<{
  readonly notice: SettingsPanelLocalizedText;
  readonly detail?: SettingsPanelLocalizedText;
}> {
  override get message() {
    const { notice } = this;
    return typeof notice === "string"
      ? notice
      : (notice.en ?? Object.values(notice)[0] ?? "");
  }
}
