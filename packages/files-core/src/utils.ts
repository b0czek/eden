import type { FilesystemLocation } from "@edenapp/types";
import { fileIcons } from "./fileIcons";
import type { FileItem } from "./types";

export const joinPath = (...parts: string[]) => {
  return parts.join("/").replace(/\/+/g, "/").replace(/\/$/, "") || "/";
};

/** Identifies a folder across volumes. */
export const folderKey = ({ volume, path }: FilesystemLocation) =>
  `${volume}:${path}`;

export const getParentPath = (path: string) => {
  if (path === "/") return "/";
  const parts = path.split("/").filter((p) => p);
  parts.pop();
  return `/${parts.join("/")}`;
};

/** Any name one path segment can hold, spaces and national letters included. */
export const isValidName = (name: string) =>
  name !== "" &&
  name !== "." &&
  name !== ".." &&
  !name.includes("/") &&
  !name.includes("\0");

const nameOrder = new Intl.Collator(undefined, { numeric: true });

/** Orders names as people count: "part 2" comes before "part 10". */
export const compareNames = (left: string, right: string) =>
  nameOrder.compare(left, right);

export const formatFileSize = (bytes: number) => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(
    sizes.length - 1,
    Math.floor(Math.log(bytes) / Math.log(k)),
  );
  return `${Math.round((bytes / k ** i) * 100) / 100} ${sizes[i]}`;
};

export const getFileIcon = (item: FileItem) => {
  if (item.isDirectory) return fileIcons.folder;

  const ext = item.name.split(".").pop()?.toLowerCase() || "";
  const iconMap: Record<string, string> = {
    txt: fileIcons.document,
    md: fileIcons.markdown,
    js: fileIcons.script,
    json: fileIcons.clipboard,
    html: fileIcons.globe,
    css: fileIcons.palette,
    png: fileIcons.image,
    jpg: fileIcons.image,
    pdf: fileIcons.pdf,
    zip: fileIcons.archive,
    edenite: fileIcons.archive,
  };

  return iconMap[ext] || fileIcons.document;
};
