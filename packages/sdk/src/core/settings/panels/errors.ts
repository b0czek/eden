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
 * `message`, and `detail` under it, in the action's failure notice. Other
 * failures show only a generic notice. `Error.message` is the English or
 * plain text, for logs.
 */
export class SettingsPanelActionFailure extends Data.TaggedError(
  "SettingsPanelActionFailure",
)<{
  readonly localizedMessage: SettingsPanelLocalizedText;
  readonly detail?: SettingsPanelLocalizedText;
}> {
  constructor(args: {
    readonly message: SettingsPanelLocalizedText;
    readonly detail?: SettingsPanelLocalizedText;
  }) {
    super({ localizedMessage: args.message, detail: args.detail });
  }

  override get message() {
    const text = this.localizedMessage;
    return typeof text === "string"
      ? text
      : (text.en ?? Object.values(text)[0] ?? "");
  }
}

/** The panel registration that owned a file's `withPath` work was released. */
export class SettingsPanelFileReleased extends Data.TaggedError(
  "SettingsPanelFileReleased",
)<{ readonly message: string }> {}
