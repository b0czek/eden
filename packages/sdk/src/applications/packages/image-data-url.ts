import * as path from "node:path";

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

export function imageDataUrl(imagePath: string, content: Buffer): string {
  const type =
    MIME_TYPES[path.extname(imagePath).toLowerCase()] ??
    "application/octet-stream";
  return `data:${type};base64,${content.toString("base64")}`;
}
