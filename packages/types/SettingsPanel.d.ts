import type { FilesystemLocation } from "./Filesystem";
import type { UserProfile } from "./User";

export type SettingsPanelLocalizedText =
  | string
  | Readonly<Record<string, string>>;
export type SettingsPanelValue =
  | string
  | number
  | boolean
  | null
  | SettingsPanelValue[]
  | { [key: string]: SettingsPanelValue };
export type SettingsPanelBadgeTone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger";
export type SettingsPanelGrant = string;
export type SettingsPanelActionGrant = string;

export interface SettingsPanelBadge {
  label: SettingsPanelLocalizedText;
  tone?: SettingsPanelBadgeTone;
}
export interface SettingsPanelValidation {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  min?: number;
  max?: number;
  step?: number;
}
export interface SettingsPanelOption {
  value: string;
  label: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
}

export type SettingsPanelActionInputSchema =
  | {
      type: "string";
      required?: boolean;
      minLength?: number;
      maxLength?: number;
      pattern?: string;
      enum?: string[];
    }
  | {
      type: "number";
      required?: boolean;
      min?: number;
      max?: number;
      enum?: number[];
    }
  | { type: "boolean"; required?: boolean }
  | {
      type: "array";
      required?: boolean;
      items?: SettingsPanelActionInputSchema;
    }
  | SettingsPanelObjectInputSchema
  | { type: "any"; required?: boolean };

export interface SettingsPanelObjectInputSchema {
  type: "object";
  required?: boolean;
  properties?: Record<string, SettingsPanelActionInputSchema>;
  additionalProperties?: boolean;
}

/** A file the operator picks before the action runs. */
export interface SettingsPanelActionFileInput {
  /** Accepted file name extensions without the dot, such as `mender`. Omit to accept any file. */
  extensions?: string[];
}

export interface SettingsPanelActionDefinition {
  id: string;
  label?: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
  grant?: SettingsPanelActionGrant;
  params?: SettingsPanelObjectInputSchema;
  value?: SettingsPanelActionInputSchema;
  fields?: SettingsPanelObjectInputSchema;
  /**
   * Ask the operator to pick a file. Requires `label`, which is the picker
   * title. Bind the action to a button.
   */
  file?: SettingsPanelActionFileInput;
}

/** An image shown above the panel title, such as a product logo. */
export interface SettingsPanelBanner {
  /** A `data:image/png`, `jpeg`, `gif`, `webp`, or `svg+xml` URL. */
  src: string;
  alt: SettingsPanelLocalizedText;
}

/** Serializable metadata that remains stable for a registration's lifetime. */
export interface SettingsPanelDefinition {
  id: string;
  parentId?: string;
  title: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
  /**
   * The sidebar icon of a top-level panel: `palette`, `settings`, `keyboard`,
   * `code`, `image`, `package`, `cpu` or `monitor`. Any other name shows a gear.
   */
  icon?: string;
  banner?: SettingsPanelBanner;
  /** Omit to add no grant requirement beyond the parent panel, if any. */
  grant?: SettingsPanelGrant;
  actions?: SettingsPanelActionDefinition[];
}

export interface SettingsPanelActionBinding {
  actionId: string;
  /** Public, client-visible parameters. Handlers must reauthorize resources. */
  params?: Record<string, SettingsPanelValue>;
}

export interface SettingsPanelActionInvocation {
  params?: Record<string, SettingsPanelValue>;
  value?: SettingsPanelValue;
  fields?: Record<string, SettingsPanelValue>;
  /** The picked file, for an action that declares `file`. */
  file?: FilesystemLocation;
}

interface SettingsPanelNodeBase {
  id: string;
  label: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
}
interface SettingsPanelInteractiveNode extends SettingsPanelNodeBase {
  action: SettingsPanelActionBinding;
  disabled?: boolean;
  /** Why the node is disabled. Shown with the control while `disabled` is true. */
  disabledReason?: SettingsPanelLocalizedText;
}

/**
 * Work in progress: `completed` of `total` units, or `indeterminate` when the
 * amount is not known. `total` is greater than 0 and `completed` is from 0 to
 * `total`.
 */
export type SettingsPanelProgress =
  | "indeterminate"
  | { completed: number; total: number };

export interface SettingsPanelStatusNode extends SettingsPanelNodeBase {
  kind: "status";
  value?: SettingsPanelLocalizedText;
  detail?: SettingsPanelLocalizedText;
  badge?: SettingsPanelBadge;
  /**
   * `code` shows `value` in a monospace font that wraps at any character,
   * for fingerprints, hashes, and paths. Settings collapses a value longer
   * than three lines and lets the operator expand it. Defaults to `text`.
   */
  format?: "text" | "code";
  progress?: SettingsPanelProgress;
}
export interface SettingsPanelToggleNode extends SettingsPanelInteractiveNode {
  kind: "toggle";
  value: boolean;
}
export interface SettingsPanelButtonNode extends SettingsPanelInteractiveNode {
  kind: "button";
  tone?: SettingsPanelBadgeTone;
  confirmation?: SettingsPanelLocalizedText;
}

interface SettingsPanelInputNodeBase extends SettingsPanelInteractiveNode {
  kind: "input";
  placeholder?: SettingsPanelLocalizedText;
  validation?: SettingsPanelValidation;
}
export interface SettingsPanelStringInputNode
  extends SettingsPanelInputNodeBase {
  input: "text" | "textarea" | "color";
  value: string;
}
export interface SettingsPanelChoiceInputNode
  extends SettingsPanelInputNodeBase {
  input: "select" | "radio";
  value: string;
  options: SettingsPanelOption[];
}
export interface SettingsPanelNumberInputNode
  extends SettingsPanelInputNodeBase {
  input: "number" | "range";
  value: number;
}
export interface SettingsPanelCheckboxInputNode
  extends SettingsPanelInputNodeBase {
  input: "checkbox";
  value: boolean;
}
export type SettingsPanelInputNode =
  | SettingsPanelStringInputNode
  | SettingsPanelChoiceInputNode
  | SettingsPanelNumberInputNode
  | SettingsPanelCheckboxInputNode;

interface SettingsPanelDialogFieldBase {
  id: string;
  label: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
  placeholder?: SettingsPanelLocalizedText;
  validation?: SettingsPanelValidation;
  autocomplete?: string;
}
export interface SettingsPanelStringDialogField
  extends SettingsPanelDialogFieldBase {
  input: "text" | "textarea" | "color";
  value?: string;
}
export interface SettingsPanelChoiceDialogField
  extends SettingsPanelDialogFieldBase {
  input: "select" | "radio";
  value?: string;
  options: SettingsPanelOption[];
}
export interface SettingsPanelNumberDialogField
  extends SettingsPanelDialogFieldBase {
  input: "number" | "range";
  value?: number;
}
export interface SettingsPanelCheckboxDialogField
  extends SettingsPanelDialogFieldBase {
  input: "checkbox";
  value?: boolean;
}
export interface SettingsPanelPasswordDialogField
  extends SettingsPanelDialogFieldBase {
  input: "password";
  value?: never;
}
export type SettingsPanelDialogField =
  | SettingsPanelStringDialogField
  | SettingsPanelChoiceDialogField
  | SettingsPanelNumberDialogField
  | SettingsPanelCheckboxDialogField
  | SettingsPanelPasswordDialogField;

export interface SettingsPanelDialogContent {
  title: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
  fields: SettingsPanelDialogField[];
  submitLabel: SettingsPanelLocalizedText;
  cancelLabel: SettingsPanelLocalizedText;
}
export interface SettingsPanelDialogNode extends SettingsPanelInteractiveNode {
  kind: "dialog";
  buttonLabel: SettingsPanelLocalizedText;
  dialog: SettingsPanelDialogContent;
}
export type SettingsPanelRowNode =
  | SettingsPanelStatusNode
  | SettingsPanelButtonNode
  | SettingsPanelToggleNode
  | SettingsPanelDialogNode;

export interface SettingsPanelCollectionItem {
  id: string;
  title: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
  detail?: SettingsPanelLocalizedText;
  badge?: SettingsPanelBadge;
  disabled?: boolean;
  /** Why the item is disabled. Shown with the item while `disabled` is true. */
  disabledReason?: SettingsPanelLocalizedText;
  nodes: SettingsPanelRowNode[];
}
export interface SettingsPanelCollectionNode extends SettingsPanelNodeBase {
  kind: "collection";
  emptyLabel?: SettingsPanelLocalizedText;
  items: SettingsPanelCollectionItem[];
}
export type SettingsPanelNode =
  | SettingsPanelStatusNode
  | SettingsPanelToggleNode
  | SettingsPanelButtonNode
  | SettingsPanelInputNode
  | SettingsPanelDialogNode
  | SettingsPanelCollectionNode;

export interface SettingsPanelSection {
  id: string;
  title?: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
  nodes: SettingsPanelNode[];
}
export interface SettingsPanelView {
  sections: SettingsPanelSection[];
}

export interface SettingsPanelProviderContext {
  panelId: string;
  sessionId: string;
  user: UserProfile;
  /** Whether `user` holds `grant` under Eden's panel and action grant rules. */
  hasGrant(grant: string): boolean;
}
export interface SettingsPanelRegistrationOptions {
  visible?: boolean;
}
export interface SettingsPanelRegistration {
  readonly panelId: string;
  /** Reload the selected panel's complete resolved snapshot. */
  invalidate(): void;
  setVisible(visible: boolean): void;
  unregister(): void;
}

export type SettingsPanelSource = "eden" | "application" | "host";
export interface SettingsPanelSummary {
  id: string;
  parentId?: string;
  title: SettingsPanelLocalizedText;
  description?: SettingsPanelLocalizedText;
  icon?: string;
  source: SettingsPanelSource;
}
export interface SettingsPanelActionAuthorization {
  id: string;
  authorized: boolean;
  /** For an action that declares `file`: its label and file input. */
  label?: SettingsPanelLocalizedText;
  file?: SettingsPanelActionFileInput;
}
interface SettingsPanelSnapshotBase extends SettingsPanelSummary {
  banner?: SettingsPanelBanner;
  actions: SettingsPanelActionAuthorization[];
}
export interface SettingsPanelGenericSnapshot
  extends SettingsPanelSnapshotBase {
  renderer: "generic";
  view: SettingsPanelView;
}
export interface SettingsPanelAppearanceSnapshot
  extends SettingsPanelSnapshotBase {
  renderer: "appearance";
  data?: SettingsPanelValue;
}
export interface SettingsPanelAppsSnapshot extends SettingsPanelSnapshotBase {
  renderer: "apps";
  data?: SettingsPanelValue;
}
export interface SettingsPanelDaemonsSnapshot
  extends SettingsPanelSnapshotBase {
  renderer: "daemons";
  data?: SettingsPanelValue;
}
export interface SettingsPanelShortcutsSnapshot
  extends SettingsPanelSnapshotBase {
  renderer: "shortcuts";
  data?: SettingsPanelValue;
}
export type SettingsPanelCustomSnapshot =
  | SettingsPanelAppearanceSnapshot
  | SettingsPanelAppsSnapshot
  | SettingsPanelDaemonsSnapshot
  | SettingsPanelShortcutsSnapshot;
export type SettingsPanelSnapshot =
  | SettingsPanelGenericSnapshot
  | SettingsPanelCustomSnapshot;

export interface SettingsPanelError {
  code:
    | "authorization"
    | "not_found"
    | "validation"
    | "load_failed"
    | "action_failed"
    | "session_changed";
  /** For `action_failed`, text for the operator: the provider's or a generic one. */
  message: SettingsPanelLocalizedText;
  fields?: Record<string, string>;
  /** More about `message` from the action's provider, shown under it. */
  detail?: SettingsPanelLocalizedText;
}
export interface SettingsPanelResponse {
  panel?: SettingsPanelSnapshot;
  error?: SettingsPanelError;
}
export interface SettingsPanelActionResponse {
  success: boolean;
  error?: SettingsPanelError;
}

/**
 * The result of `settings/open-panel`.
 * `panel-unavailable`: the panel does not exist or the session user cannot see it.
 * `display-unavailable`: no single installed app can show settings panels.
 */
export type SettingsOpenPanelResult =
  | { success: true }
  | {
      success: false;
      error: "panel-unavailable" | "display-unavailable";
      message: string;
    };
