import type { ServiceDeclaration } from "./channels";

/**
 * Window Mode Configuration
 *
 * Defines how an app's window can be displayed
 */
export type WindowMode = "floating" | "tiled" | "both";

/**
 * CSS injection mode for app views
 * - "full": Inject complete CSS (tokens + utilities + components)
 * - "tokens": Inject only CSS custom property definitions
 * - "none": Don't inject any CSS
 */
export type CSSInjectionMode = "none" | "tokens" | "full";
export type AppFrameInjectionMode =
  | "none"
  | "window-only"
  | "controls"
  | "full"
  | boolean;

export interface WindowInjectionOptions {
  /**
   * Control Eden CSS injection (default: "full")
   * - "full": Complete CSS including tokens, utilities, and components
   * - "tokens": Only CSS custom property definitions (variables)
   * - "none": No CSS injection
   */
  css?: CSSInjectionMode;

  /**
   * Inject Eden app frame runtime and visuals (default: true).
   * - true | "full": full Eden frame (rounded container + system top bar controls)
   * - "controls": the app renders its own top bar, and Eden puts the window
   *   controls at the right end of it. The bar leaves
   *   `--eden-app-frame-controls-width` free there and marks itself with
   *   `data-eden-drag-region`
   * - "window-only": keep frame runtime/container, but app renders its own top bar
   * - false | "none": disable app frame injection entirely
   */
  appFrame?: AppFrameInjectionMode;
}

export interface WindowConfig {
  /** Window display modes supported by the app */
  mode: WindowMode;

  /**
   * Preferred initial mode when the app supports both floating and tiled.
   * If omitted, Eden prefers tiled when tiling is enabled, otherwise floating.
   */
  defaultMode?: Exclude<WindowMode, "both">;

  /** Default window size for floating mode */
  defaultSize?: {
    width: number;
    height: number;
  };

  /** Default window position for floating mode (if not specified, will be centered) */
  defaultPosition?: {
    x: number;
    y: number;
  };

  /** Minimum window size */
  minSize?: {
    width: number;
    height: number;
  };

  /** Maximum window size */
  maxSize?: {
    width: number;
    height: number;
  };

  /** Whether the window can be resized (default: true for floating, false for tiled) */
  resizable?: boolean;

  /** Whether the window can be moved (default: true for floating, false for tiled) */
  movable?: boolean;

  /** Whether to show the title in the title bar (default: true) */
  showTitle?: boolean;

  /** Whether to show the minimize button in the title bar (default: true) */
  showMinimize?: boolean;

  /**
   * Stacking priority for overlay windows (default: 0).
   * Higher-priority overlays are displayed above lower-priority overlays.
   * Within the same priority, normal view recency controls ordering.
   */
  overlayPriority?: number;

  /** Controls which Eden runtime helpers are injected into the app */
  injections?: WindowInjectionOptions;

  /**
   * How interface scaling is handled for this app.
   * - "auto": SDK applies interface scale automatically (default for regular apps)
   * - "manual": SDK doesn't apply scaling, app handles it (default for overlays)
   */
  scaling?: "auto" | "manual";
}

/**
 * File handler configuration for apps that can open files
 */
export interface FileHandlerConfig {
  /** Display name for this handler (e.g., "Text Documents") */
  name: string;

  /** File extensions this handler supports (without dot, e.g., ["txt", "md"]) */
  extensions?: string[];

  /**
   * MIME types this handler supports.
   * Supports exact matches (e.g. "application/json") and type wildcards
   * (e.g. "text/*").
   */
  mimeTypes?: string[];

  /** Whether this handler can open directories */
  directories?: boolean;
}

/**
 * Supported setting input types
 */
export type SettingType =
  | "text"
  | "number"
  | "checkbox"
  | "radio"
  | "select"
  | "toggle"
  | "textarea"
  | "color"
  | "range";

/**
 * Option for radio/select settings
 */
export interface SettingOption {
  /** Value stored when this option is selected */
  value: string;
  /** Display label for this option */
  label: string | Record<string, string>;
  /** Optional description for this option */
  description?: string | Record<string, string>;
}

/**
 * Individual setting definition
 */
export interface SettingDefinition {
  /** Unique key for this setting */
  key: string;
  /** Display label */
  label: string | Record<string, string>;
  /** Description shown as help text */
  description?: string | Record<string, string>;
  /** Grant key used for access control */
  grant?: string;
  /** App IDs allowed to read this setting from the owner's namespace */
  sharedWith?: string[];
  /** Input type */
  type: SettingType;
  /** Default value (as string, will be parsed based on type) */
  defaultValue?: string;
  /** Options for radio/select types */
  options?: SettingOption[];
  /** Placeholder for text/textarea */
  placeholder?: string;
  /** Min value for number/range */
  min?: number;
  /** Max value for number/range */
  max?: number;
  /** Step for number/range */
  step?: number;
}

/**
 * Settings category (group of related settings)
 */
export interface SettingsCategory {
  /** Category ID */
  id: string;
  /** Display name */
  name: string | Record<string, string>;
  /** Category description (optional) */
  description?: string | Record<string, string>;
  /** Category icon (optional) */
  icon?: string;
  /** Optional custom view ID for system settings */
  view?: string;
  /** Grant key used for access control */
  grant?: string;
  /** Grant scope (default: "settings") */
  grantScope?: "settings" | "global";
  /** Settings in this category */
  settings: SettingDefinition[];
}

/** What Eden does when an action is triggered while its app is stopped. */
export type AppActionWhenStopped = "launch" | "fail";

/**
 * A global action that an app declares in its manifest.
 * Its full ID is `<appId>/<id>`.
 */
export interface AppActionDeclaration {
  /** Action ID, unique in the app: lowercase letters, numbers, dots, and hyphens. */
  id: string;
  /** Display label */
  label: string | Record<string, string>;
  /** Optional description */
  description?: string | Record<string, string>;
  /** Icon path relative to the package root. */
  icon?: string;
  /** Keys bound to the action when the machine has no override. */
  defaultKeys?: string[];
  /** What Eden does when the app is stopped (default: "fail"). */
  whenStopped?: AppActionWhenStopped;
}

/**
 * App-specific grant definition
 */
export type AppGrantDefinition =
  | AppGrantDefinitionApp
  | AppGrantDefinitionPreset;

export interface AppGrantDefinitionApp {
  /** Grant scope (default) */
  scope?: "app";
  /** Grant ID (namespaced by app ID at runtime) */
  id: string;
  /** Human-readable label */
  label: string | Record<string, string>;
  /** Optional description */
  description?: string | Record<string, string>;
  /** Optional permissions unlocked by this grant */
  permissions?: string[];
}

export interface AppGrantDefinitionPreset {
  /** Grant scope */
  scope: "preset";
  /** Preset ID (resolved by Eden at runtime) */
  preset: string;
}

/**
 * Resolved grant definition with full metadata.
 * Used after preset resolution - both app and preset grants normalize to this shape.
 */
export interface ResolvedGrant {
  /** Grant scope - "app" for app-specific, "preset" for system-wide presets */
  scope: "app" | "preset";
  /** Grant ID - unique identifier for this grant */
  id: string;
  /** Human-readable label */
  label: string | Record<string, string>;
  /** Optional description */
  description?: string | Record<string, string>;
  /** Permissions unlocked by this grant */
  permissions: string[];
  /** Original preset ID (only present for preset grants) */
  preset?: string;
}

/** Fields shared by every Eden package manifest. */
export interface PackageManifestBase {
  /** Globally unique package identifier. */
  id: string;

  /**
   * Human-readable package name.
   * Can be a simple string or a map of locales to names (e.g. { "en": "Files", "pl": "Pliki" })
   */
  name: string | Record<string, string>;

  /** Version string (semver recommended) */
  version: string;

  /** Package description: a string or a map of locales, like the name. */
  description?: string | Record<string, string>;

  /** Package author information. */
  author?: string;

  /** Icon path relative to the package root. */
  icon?: string;
}

/**
 * Defines the structure of an executable Eden app package.
 * Each app must include a manifest.json file with this structure.
 */
export interface AppManifest extends PackageManifestBase {
  /** Package kind. Omitted manifests are treated as apps for compatibility. */
  kind?: "app";

  /** Entry point for the backend worker thread */
  backend?: {
    /** Path to the backend entry file (relative to app root) */
    entry: string;

    /** Worker thread options */
    options?: {
      /** Resource limits for the worker */
      resourceLimits?: {
        maxOldGenerationSizeMb?: number;
        maxYoungGenerationSizeMb?: number;
        codeRangeSizeMb?: number;
      };
    };
  };

  /**
   * Frontend configuration.
   * Optional - omit for backend-only apps (daemons).
   * At least one of `frontend` or `backend` must be defined.
   */
  frontend?: {
    /** Path to the frontend HTML entry file */
    entry: string;

    /** WebContentsView options */
    options?: {
      /** Enable Node.js integration in the view (default: false) */
      nodeIntegration?: boolean;

      /** Enable context isolation (default: true) */
      contextIsolation?: boolean;

      /** Preload script path (relative to app root) */
      preload?: string;
    };
  };

  /** Window configuration */
  window?: WindowConfig;

  /** Build configuration (for prebuilt apps) */
  build?: {
    /** Command to build the app (e.g., "npm run build") */
    command: string;
    /** Working directory for build command (relative to app root) */
    cwd?: string;
    /** Whether this app may build alongside other apps (default: true) */
    concurrent?: boolean;
  };

  /** Commands used when the app is mounted directly from source. */
  development?: {
    frontend?: {
      command: string;
      cwd?: string;
      /** Renderer URL. Both command and URL may contain `{port}`. */
      url: string;
    };
    backend?: {
      command: string;
      cwd?: string;
    };
  };

  /**
   * Permissions requested by this app.
   * Supports glob patterns: "fs/*" for all fs permissions, "*" for all permissions.
   */
  permissions?: string[];

  /**
   * File types this app can handle.
   * Used for "open with" functionality and automatic handler detection.
   */
  fileHandlers?: FileHandlerConfig[];

  /**
   * Whether this app runs as a system overlay.
   * Overlays are rendered above regular apps.
   */
  overlay?: boolean;

  /**
   * Whether this app is hidden from the app launcher/dock.
   * Hidden apps are not shown in listed apps unless explicitly requested.
   */
  hidden?: boolean;

  /**
   * Services this app exposes for other apps to connect to.
   * Declaring services here documents the app's API and enables
   * optional access control via allowedClients.
   */
  services?: ServiceDeclaration[];

  /**
   * App settings configuration.
   * Defines settings categories and individual settings that can be configured.
   */
  settings?: SettingsCategory[];

  /**
   * Global actions that this app owns.
   * Users bind keys or other triggers to them.
   */
  actions?: AppActionDeclaration[];

  /**
   * App-specific user grants for feature-level access control.
   */
  grants?: AppGrantDefinition[];

  /**
   * Additional files or directories to include in the bundle.
   * Use this to include files that are normally excluded (e.g., node_modules with native bindings).
   * Paths are relative to the app root.
   * @example ["node_modules/@example/native-addon", "node_modules/better-sqlite3"]
   */
  include?: string[];

  /** DLC extension points exposed by this app. */
  dlc?: {
    extensionPoints: DlcExtensionPoint[];
  };
}

/** A named, strictly-versioned extension point exposed by an app. */
export interface DlcExtensionPoint {
  id: string;
  /** Strict SemVer version implemented by the host. */
  version: string;
}

export type DlcMetadata =
  | null
  | boolean
  | number
  | string
  | DlcMetadata[]
  | { [key: string]: DlcMetadata };

/** A contribution made by a DLC to one host extension point. */
export interface DlcContribution {
  extensionPoint: string;
  /** SemVer range accepted by this contribution. */
  requires: string;
  /** Opaque host-defined JSON. Eden stores but never interprets this value. */
  metadata?: DlcMetadata;
}

/**
 * A data package bound to exactly one installed host app.
 * DLC packages have no independent execution identity.
 */
export interface DlcManifest extends PackageManifestBase {
  kind: "dlc";
  hostAppId: string;
  contributions: DlcContribution[];
  /** Additional file types opened by the host while this DLC is installed. */
  fileHandlers?: FileHandlerConfig[];
}

/** Any manifest supported by an .edenite package. */
export type PackageManifest = AppManifest | DlcManifest;

/**
 * Runtime App Manifest
 *
 * Extended manifest with computed runtime fields.
 * This is what Eden uses internally after loading and processing an app.
 */
export interface RuntimeAppManifest extends AppManifest {
  /** Installed app manifests always carry an explicit package discriminator. */
  kind: "app";

  /** Whether this is a prebuilt system app */
  isPrebuilt: boolean;

  /** Whether this app is mounted directly from a development source tree. */
  isDevelopment: boolean;

  /** Whether this is a core app (always allowed to launch) */
  isCore: boolean;

  /** Whether this app is restricted to vendor users */
  isRestricted: boolean;

  /** Grants with presets resolved to full definitions */
  resolvedGrants: ResolvedGrant[];
}

/** Installed DLC manifest with runtime package provenance. */
export interface RuntimeDlcManifest extends DlcManifest {
  /** Whether this DLC is bundled with Eden rather than user-installed. */
  isPrebuilt: boolean;
}

/** Manifest for an installed app or DLC package. */
export type InstalledPackageManifest = RuntimeAppManifest | RuntimeDlcManifest;
