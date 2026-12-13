/** The part of a resource that a `Range` request header selects. */
export type ByteRangeSelection =
  | { kind: "full" }
  /** `start` and `end` are inclusive byte offsets. */
  | { kind: "partial"; start: number; end: number }
  | { kind: "unsatisfiable" };

const rangeSpec = /^(\d*)-(\d*)$/;

/**
 * Select one byte range of a resource with `size` bytes.
 *
 * Supports `bytes=X-Y`, `bytes=X-`, and `bytes=-N`. A missing, malformed, or
 * multiple-range header selects the full resource, which RFC 9110 permits.
 */
export function selectByteRange(
  header: string | undefined,
  size: number,
): ByteRangeSelection {
  const match = header?.trim().match(/^bytes\s*=\s*(.*)$/i);
  if (!match) return { kind: "full" };
  const spec = match[1].replace(/\s+/g, "");
  if (spec.includes(",")) return { kind: "full" };
  const bounds = spec.match(rangeSpec);
  if (!bounds) return { kind: "full" };
  const [, first, last] = bounds;
  if (!first && !last) return { kind: "full" };

  if (!first) {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return { kind: "unsatisfiable" };
    return {
      kind: "partial",
      start: Math.max(0, size - suffix),
      end: size - 1,
    };
  }

  const start = Number(first);
  const requestedEnd = last ? Number(last) : Number.POSITIVE_INFINITY;
  if (requestedEnd < start) return { kind: "full" };
  if (start >= size) return { kind: "unsatisfiable" };
  return { kind: "partial", start, end: Math.min(requestedEnd, size - 1) };
}

export interface ByteRangeResponse {
  status: 200 | 206 | 416;
  /** First byte to send. */
  start: number;
  /** Number of bytes to send. */
  length: number;
  headers: Record<string, string>;
}

/** Describe the status, headers, and byte span that answer a range selection. */
export function byteRangeResponse(
  selection: ByteRangeSelection,
  size: number,
): ByteRangeResponse {
  switch (selection.kind) {
    case "full":
      return {
        status: 200,
        start: 0,
        length: size,
        headers: { "Accept-Ranges": "bytes", "Content-Length": String(size) },
      };
    case "partial": {
      const length = selection.end - selection.start + 1;
      return {
        status: 206,
        start: selection.start,
        length,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Length": String(length),
          "Content-Range": `bytes ${selection.start}-${selection.end}/${size}`,
        },
      };
    }
    case "unsatisfiable":
      return {
        status: 416,
        start: 0,
        length: 0,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Range": `bytes */${size}`,
        },
      };
  }
}
