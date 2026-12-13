import type { FilesystemLocation } from "@edenapp/types";

export type MediaKind = "image" | "video";

export const IMAGE_EXTENSIONS = [
  "apng",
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

/** Media kind of a detected content type, for files without a known extension. */
export function getMediaKindFromType(
  contentType: string | null | undefined,
): MediaKind | undefined {
  const type = contentType?.toLowerCase().split(";")[0].trim() ?? "";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  return undefined;
}

/** Hidden files start with a dot, including `._` resource fork sidecars. */
export function isHiddenName(name: string): boolean {
  return name.startsWith(".");
}

/** Sorts file names the way people count: "2.png" comes before "10.png". */
export function compareFileNames(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/**
 * Supported media names from a directory listing, in natural order. Hidden
 * files are left out unless the opened file is hidden. The opened file is
 * always kept, also when only its content identifies it as media.
 */
export function listMediaFiles(
  names: readonly string[],
  opened?: string,
): string[] {
  const showHidden = opened !== undefined && isHiddenName(opened);
  return names
    .filter(
      (name) =>
        name === opened ||
        (getMediaKind(name) !== undefined &&
          (showHidden ? !name.startsWith("._") : !isHiddenName(name))),
    )
    .sort(compareFileNames);
}

/**
 * The name `delta` places after `name` in a sorted listing. When `name` is
 * not in the listing, for example after it was removed, the neighbours are
 * found from its sort position.
 */
export function neighbour(
  names: readonly string[],
  name: string,
  delta: number,
): string | undefined {
  const index = names.indexOf(name);
  if (index >= 0) return names[index + delta];
  const after = names.findIndex(
    (candidate) => compareFileNames(candidate, name) > 0,
  );
  const insertion = after < 0 ? names.length : after;
  return names[delta > 0 ? insertion + delta - 1 : insertion + delta];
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

export function clampVolume(volume: number): number {
  return Math.round(Math.min(1, Math.max(0, volume)) * 100) / 100;
}

/**
 * Names of a listing that can be shown: entries known not to be files and
 * entries that were skipped, for example because they could not be opened,
 * are left out.
 */
export function visibleNames(
  names: readonly string[],
  isFile: ReadonlyMap<string, boolean>,
  skipped: ReadonlySet<string>,
): string[] {
  return names.filter(
    (name) => isFile.get(name) !== false && !skipped.has(name),
  );
}

/**
 * Keeps only skipped names that are still in the folder, so a file that is
 * created again under a skipped name is listed again.
 */
export function retainSkipped(
  skipped: ReadonlySet<string>,
  names: readonly string[],
): Set<string> {
  const present = new Set(names);
  return new Set([...skipped].filter((name) => present.has(name)));
}

/** Adds a name to a sorted listing, keeping natural order. */
export function insertName(names: readonly string[], name: string): string[] {
  return names.includes(name)
    ? [...names]
    : [...names, name].sort(compareFileNames);
}
