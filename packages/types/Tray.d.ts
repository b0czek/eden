import type { NotificationType } from "./index";

/** A button that an app shows in the shell tray. */
export interface TrayItem {
  /** The app that registered the item. */
  appId: string;
  /** The item ID. It is unique for each app. */
  id: string;
  /** The icon as an SVG data URL. */
  icon: string;
  /** The accessible name and tooltip of the button. */
  label: string;
  /** A count that the shell shows on the button. 0 shows no badge. */
  badge: number;
  /** The colour of the badge. */
  badgeTone: NotificationType;
}
