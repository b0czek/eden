/** The app or shell that owns an action. */
export interface ActionOwner {
  /** The owning app ID, or `eden` for shell actions. */
  appId: string;
  /** The owner's display name. */
  name: string | Record<string, string>;
  /** The owner's icon as a data URL. */
  icon?: string;
}

/** A global action that users can bind triggers to. */
export interface ActionInfo {
  /** The full action ID: `<appId>/<localId>`. */
  id: string;
  owner: ActionOwner;
  label: string | Record<string, string>;
  description?: string | Record<string, string>;
  /** The action icon as a data URL. */
  icon?: string;
  /** Whether a trigger can run the action now. The owner sets it while it runs. */
  available: boolean;
  /** Why the action is unavailable, as the owner gave it. */
  reason?: string;
}
