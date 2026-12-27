/** Icons are small on screen, but a small file can unpack to gigabytes. */
const MAX_PIXELS_PER_SIDE = 2048;
const MAX_SVG_SIZE = 64 * 1024;
const PNG_START = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
/** Shapes, gradients, clips and shadows: nothing that embeds other content. */
const SVG_ELEMENT =
  /^(svg|g|defs|title|desc|path|rect|circle|ellipse|line|polyline|polygon|text|tspan|linearGradient|radialGradient|stop|clipPath|filter|fe(?!Image)\w+)$/;
const SVG_EMBEDDING = /<!(DOCTYPE|ENTITY)|data:|&#|\\/i;
/** A reference to anything but an element of the same icon. */
const SVG_OUTSIDE_REFERENCE = /url\((?!\s*["']?#)|href\s*=(?!\s*["']#)/i;
/** Clips can use each other, so that each one multiplies the drawing work. */
const MAX_SVG_CLIPS = 8;

/**
 * A data URL for the icon of a package that nobody has trusted yet: a PNG of
 * normal size or a plain SVG, by content and not by file name. Undefined for
 * anything else.
 */
export function fileIconUrl(content: Buffer): string | undefined {
  if (content.subarray(0, PNG_START.length).equals(PNG_START)) {
    if (content.length < 24) return undefined;
    const largest = Math.max(
      content.readUInt32BE(16),
      content.readUInt32BE(20),
    );
    if (largest > MAX_PIXELS_PER_SIDE) return undefined;
    return `data:image/png;base64,${content.toString("base64")}`;
  }
  if (content.length > MAX_SVG_SIZE) return undefined;
  const text = content.toString("utf8");
  const elements = [...text.matchAll(/<([^\s/>!?]+)/g)].map(([, name]) => name);
  if (
    !elements.includes("svg") ||
    !elements.every((name) => SVG_ELEMENT.test(name)) ||
    SVG_EMBEDDING.test(text) ||
    SVG_OUTSIDE_REFERENCE.test(text) ||
    (text.match(/clip-path/gi) ?? []).length > MAX_SVG_CLIPS
  )
    return undefined;
  return `data:image/svg+xml;base64,${content.toString("base64")}`;
}
