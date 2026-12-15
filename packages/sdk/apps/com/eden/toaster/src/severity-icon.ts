import type { NotificationType } from "@edenapp/types";
import alertOctagonIcon from "./icons/alert-octagon.svg?raw";
import alertTriangleIcon from "./icons/alert-triangle.svg?raw";
import checkCircleIcon from "./icons/check-circle.svg?raw";
import infoIcon from "./icons/info.svg?raw";

const ICONS: Record<NotificationType, string> = {
  info: infoIcon,
  success: checkCircleIcon,
  warning: alertTriangleIcon,
  danger: alertOctagonIcon,
};

/** The SVG markup of the icon that shows a notification's severity. */
export function severityIcon(type: NotificationType): string {
  return ICONS[type];
}
