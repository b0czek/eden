import type { FilesystemLocation } from "@edenapp/types";

export type MediaKind = "image" | "video";

export const IMAGE_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "avif",
  "svg",
  "bmp",
  "ico",
] as const;

export const VIDEO_EXTENSIONS = [
  "mp4",
  "m4v",
  "webm",
  "mkv",
  "mov",
  "ogv",
] as const;

const imageExtensions = new Set<string>(IMAGE_EXTENSIONS);
const videoExtensions = new Set<string>(VIDEO_EXTENSIONS);

export function getFileName(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? "";
}

export function getParentPath(path: string): string {
  const parts = path.split("/").filter(Boolean);
  parts.pop();
  return `/${parts.join("/")}`;
}

export function joinPath(directory: string, name: string): string {
  return directory.endsWith("/")
    ? `${directory}${name}`
    : `${directory}/${name}`;
}

function getExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Returns the kind of media a file name refers to, or undefined. */
export function getMediaKind(name: string): MediaKind | undefined {
  const extension = getExtension(name);
  if (imageExtensions.has(extension)) return "image";
  if (videoExtensions.has(extension)) return "video";
  return undefined;
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/** Sorts file names the way people count: "2.png" comes before "10.png". */
export function compareFileNames(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/** Supported media names from a directory listing, in natural order. */
export function listMediaFiles(names: readonly string[]): string[] {
  return names
    .filter((name) => getMediaKind(name) !== undefined)
    .sort(compareFileNames);
}

export function sameLocation(
  a: FilesystemLocation | undefined,
  b: FilesystemLocation | undefined,
): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.volume === b.volume &&
    a.path === b.path
  );
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}`
    : `${minutes}:${secs}`;
}

/**
 * The playback time after a relative seek, kept within the video. Returns
 * undefined while the length of the video is unknown.
 */
export function seekTarget(
  current: number,
  delta: number,
  duration: number,
): number | undefined {
  if (!Number.isFinite(duration) || duration <= 0) return undefined;
  return Math.min(duration, Math.max(0, current + delta));
}
