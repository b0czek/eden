import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { WASMagic } from "wasmagic";
import { fromPromise } from "../../core/effects/io";

/** Number of leading bytes that content detection reads. */
export const MIME_DETECTION_BYTES = 8192;

/** Lowercase MIME type without parameters, such as `image/png`. */
export function normalizeMimeType(mimeType: string): string {
  return mimeType.toLowerCase().split(";")[0].trim();
}

/**
 * Creates a content type detector. The detector loads its WASM module on the
 * first detection and keeps it after a successful load.
 */
export const createMimeDetector = Effect.fn(function* () {
  const detector = yield* Effect.cachedWithTTL(
    fromPromise(() => WASMagic.create()),
    (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero),
  );
  return {
    /** Detects the MIME type of leading file bytes. */
    detect: (bytes: Uint8Array) =>
      bytes.byteLength === 0
        ? // An empty file has no type, and does not load the detector.
          Effect.succeed(undefined)
        : Effect.map(detector, (magic) =>
            normalizeMimeType(magic.detect(Buffer.from(bytes))),
          ),
  };
});
