export interface ResourceUrl {
  hostname: string;
  /** Decoded path segments. None can be empty, `.`, `..`, or hold a separator. */
  segments: string[];
}

/** Parse a resource URL, or return undefined when it is not a plain path. */
export function parseResourceUrl(
  urlValue: string,
  scheme: string,
): ResourceUrl | undefined {
  try {
    const url = new URL(urlValue);
    if (url.protocol !== `${scheme}:`) return undefined;
    const segments = url.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
    const plain = segments.every(
      (segment) =>
        segment !== "." && segment !== ".." && !/[/\\\0]/.test(segment),
    );
    return plain ? { hostname: url.hostname, segments } : undefined;
  } catch {
    return undefined;
  }
}
