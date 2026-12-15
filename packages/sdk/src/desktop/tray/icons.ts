import { TrayIconInvalid } from "./errors";

/** The largest SVG markup, in UTF-8 bytes, that a tray icon can use. */
export const TRAY_ICON_MAX_BYTES = 64 * 1024;

const SVG_MARKUP = /^(<\?xml[^>]*\?>\s*)?<svg[\s>]/;

/** Return SVG markup as a base64 data URL that the shell can put in CSS. */
export function trayIconDataUrl(
  appId: string,
  itemId: string,
  icon: string,
): string | TrayIconInvalid {
  const invalid = (message: string) =>
    new TrayIconInvalid({ appId, itemId, message });
  const markup = icon.trim();
  if (!SVG_MARKUP.test(markup))
    return invalid("Tray icon must be SVG markup that starts with <svg");
  const content = Buffer.from(markup, "utf8");
  if (content.length > TRAY_ICON_MAX_BYTES)
    return invalid(`Tray icon exceeds ${TRAY_ICON_MAX_BYTES} bytes`);
  return `data:image/svg+xml;base64,${content.toString("base64")}`;
}
