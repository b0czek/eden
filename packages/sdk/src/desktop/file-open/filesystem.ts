import type { FilesystemLocation } from "@edenapp/types";
import * as Effect from "effect/Effect";
import {
  createMimeDetector,
  MIME_DETECTION_BYTES,
} from "../../platform/filesystem/mime-detection";
import { io } from "../../platform/filesystem/native-io";
import type { Filesystem } from "../../platform/filesystem/service";
import { log } from "../../platform/logging/logger";

/** Keep the volume lease through metadata/content I/O and defer the WASM load. */
export const createFileInspection = Effect.fn(function* (
  filesystem: Pick<Filesystem, "withVolume">,
) {
  const detector = yield* createMimeDetector();
  const detectMimeType = Effect.fn(function* (fullPath: string) {
    return yield* Effect.gen(function* () {
      const handle = yield* io.open(fullPath);
      const buffer = Buffer.alloc(MIME_DETECTION_BYTES);
      const bytesRead = yield* handle.read(buffer, 0);
      return yield* detector.detect(buffer.subarray(0, bytesRead));
    }).pipe(
      Effect.scoped,
      Effect.catch((error) =>
        Effect.sync(() => {
          log.warn(`Failed to detect MIME type for ${fullPath}:`, error);
          return undefined;
        }),
      ),
    );
  });
  return {
    inspect: (location: FilesystemLocation) =>
      filesystem.withVolume(location, (fullPath) =>
        Effect.gen(function* () {
          const stats = yield* io.stat(fullPath);
          const isDirectory = stats.isDirectory();
          return {
            isDirectory,
            mimeType: isDirectory ? undefined : yield* detectMimeType(fullPath),
          };
        }),
      ),
    isDirectory: (location: FilesystemLocation) =>
      filesystem.withVolume(location, (fullPath) =>
        io.stat(fullPath).pipe(Effect.map((stat) => stat.isDirectory())),
      ),
  };
});
