import { randomBytes } from "node:crypto";
import * as path from "node:path";
import type { FilesystemHandle } from "@edenapp/types";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { listen } from "../../core/events/scoped";
import type { PlatformProtocolRequest } from "../ports/types";
import { byteRangeResponse, selectByteRange } from "../resources/byte-ranges";
import type {
  ResourceProtocols,
  ResourceResponse,
} from "../resources/protocols";
import { FilesystemHandleRejected } from "./errors";
import { createMimeDetector, MIME_DETECTION_BYTES } from "./mime-detection";
import { FilesystemViews } from "./ports";
import { Filesystem } from "./service";

export interface FileStreamUrls {
  /**
   * Return the stream URL of an open read handle for one app view. The same
   * handle and view always receive the same URL. Synchronously throws
   * FilesystemHandleRejected.
   */
  url(handle: FilesystemHandle, webContentsId: number | undefined): string;
}

export const FileStreamUrls = Context.Service<
  "eden/FileStreamUrls",
  FileStreamUrls
>("eden/FileStreamUrls");

export type FileStreamProtocols = ResourceProtocols;
// @eden-effect-next-line unresolved-requirements -- Protocol registration belongs to the caller-owned acquisition scope.
export const FileStreamProtocols = Context.Service<
  "eden/FileStreamProtocols",
  FileStreamProtocols
>("eden/FileStreamProtocols");

export const FILE_STREAM_SCHEME = "eden-file";
const AUTHORITY = "stream";
/** Upper bound for one body chunk read from the descriptor. */
const CHUNK_BYTES = 256 * 1024;

/** The file became shorter than the range that a response promised. */
export class FileStreamTruncated extends Data.TaggedError(
  "FileStreamTruncated",
)<{ message: string; handleId: string; position: number }> {}

interface Binding {
  webContentsId: number;
  handleId: string;
  /** Undefined until the file content has been checked. */
  contentType: string | undefined;
}

const contentTypes: Record<string, string> = {
  ".apng": "image/apng",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".m4v": "video/mp4",
  ".mkv": "video/x-matroska",
  ".mov": "video/quicktime",
  ".mp4": "video/mp4",
  ".ogv": "video/ogg",
  ".webm": "video/webm",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".oga": "audio/ogg",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".weba": "audio/webm",
  ".vtt": "text/vtt; charset=utf-8",
};

const UNKNOWN_CONTENT_TYPE = "application/octet-stream";

/** Content type for a file name, from its extension. */
export function streamContentType(fileName: string): string {
  return (
    contentTypes[path.posix.extname(fileName).toLowerCase()] ??
    UNKNOWN_CONTENT_TYPE
  );
}

/** Detected types that a stream can declare when the extension is unknown. */
export function isStreamableMediaType(mimeType: string | undefined): boolean {
  return mimeType !== undefined && /^(image|video|audio)\//.test(mimeType);
}

function parseToken(urlValue: string): string | undefined {
  try {
    const url = new URL(urlValue);
    if (url.protocol !== `${FILE_STREAM_SCHEME}:` || url.hostname !== AUTHORITY)
      return undefined;
    const segments = url.pathname.split("/").filter(Boolean);
    return segments.length === 1 ? segments[0] : undefined;
  } catch {
    return undefined;
  }
}

export const FileStreamUrlsLive = Layer.effect(
  FileStreamUrls,
  Effect.gen(function* () {
    const files = yield* Filesystem;
    const views = yield* FilesystemViews;
    const protocols = yield* FileStreamProtocols;
    const detector = yield* createMimeDetector();
    const bindings = new Map<string, Binding>();
    const tokenByViewHandle = new Map<string, string>();
    const tokensByHandle = new Map<string, Set<string>>();
    const tokensByView = new Map<number, Set<string>>();

    const knownContentType = (filePath: string) => {
      const type = streamContentType(filePath);
      return type === UNKNOWN_CONTENT_TYPE ? undefined : type;
    };

    /** Detects the type of a file without a known extension from its content. */
    const resolveContentType = (binding: Binding) =>
      Effect.gen(function* () {
        if (binding.contentType !== undefined) return binding.contentType;
        const buffer = Buffer.alloc(MIME_DETECTION_BYTES);
        const bytesRead = yield* files.useOwnedHandle(
          binding.handleId,
          (file) => file.read(buffer, 0),
        );
        const detected = yield* detector.detect(buffer.subarray(0, bytesRead));
        binding.contentType = isStreamableMediaType(detected)
          ? (detected as string)
          : UNKNOWN_CONTENT_TYPE;
        return binding.contentType;
      }).pipe(
        // A closed handle still ends the request; other failures only lose
        // the detected type, and later requests do not detect it again.
        Effect.catch((error) =>
          error instanceof FilesystemHandleRejected
            ? Effect.fail(error)
            : Effect.sync(() => {
                binding.contentType = UNKNOWN_CONTENT_TYPE;
                return UNKNOWN_CONTENT_TYPE;
              }),
        ),
      );

    const viewHandleKey = (webContentsId: number, handleId: string) =>
      `${webContentsId}\0${handleId}`;

    function index<K>(map: Map<K, Set<string>>, key: K, token: string) {
      let tokens = map.get(key);
      if (!tokens) {
        tokens = new Set();
        map.set(key, tokens);
      }
      tokens.add(token);
    }

    function revoke(token: string): void {
      const binding = bindings.get(token);
      if (!binding) return;
      bindings.delete(token);
      tokenByViewHandle.delete(
        viewHandleKey(binding.webContentsId, binding.handleId),
      );
      tokensByHandle.get(binding.handleId)?.delete(token);
      if (tokensByHandle.get(binding.handleId)?.size === 0)
        tokensByHandle.delete(binding.handleId);
      tokensByView.get(binding.webContentsId)?.delete(token);
      if (tokensByView.get(binding.webContentsId)?.size === 0)
        tokensByView.delete(binding.webContentsId);
    }

    function url(
      handle: FilesystemHandle,
      webContentsId: number | undefined,
    ): string {
      if (webContentsId === undefined)
        throw new FilesystemHandleRejected({
          handleId: handle.handleId,
          message: "Stream URLs are available only to app views",
        });
      const info = files.inspectHandle(handle);
      if (info.mode !== "read")
        throw new FilesystemHandleRejected({
          handleId: handle.handleId,
          message: "Stream URLs require a handle opened for reading",
        });
      const key = viewHandleKey(webContentsId, info.handleId);
      let token = tokenByViewHandle.get(key);
      if (!token) {
        token = randomBytes(32).toString("base64url");
        bindings.set(token, {
          webContentsId,
          handleId: info.handleId,
          contentType: knownContentType(info.location.path),
        });
        tokenByViewHandle.set(key, token);
        index(tokensByHandle, info.handleId, token);
        index(tokensByView, webContentsId, token);
      }
      return `${FILE_STREAM_SCHEME}://${AUTHORITY}/${token}`;
    }

    function authorize(request: PlatformProtocolRequest): boolean {
      if (request.method !== "GET" && request.method !== "HEAD") return false;
      if (request.webContentsId === undefined) return false;
      const token = parseToken(request.url);
      const binding = token ? bindings.get(token) : undefined;
      return binding?.webContentsId === request.webContentsId;
    }

    const serve = (
      request: PlatformProtocolRequest,
    ): Effect.Effect<ResourceResponse, Error> =>
      Effect.gen(function* () {
        const token = parseToken(request.url);
        const binding = token ? bindings.get(token) : undefined;
        if (!binding) return { status: 404 };
        const { handleId } = binding;
        const stats = yield* files.useOwnedHandle(handleId, (file) =>
          file.stat(),
        );
        const contentType = yield* resolveContentType(binding);
        const range = byteRangeResponse(
          selectByteRange(request.headers?.range, stats.size),
          stats.size,
        );
        const response: ResourceResponse = {
          status: range.status,
          headers: {
            ...range.headers,
            "Content-Type": contentType,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox",
            "Cross-Origin-Resource-Policy": "cross-origin",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Expose-Headers":
              "Accept-Ranges, Content-Length, Content-Range",
          },
        };
        if (range.status === 416 || request.method === "HEAD") return response;

        let position = range.start;
        const end = range.start + range.length;
        const readChunk = () =>
          Effect.suspend(() => {
            if (position >= end) return Effect.succeed(undefined);
            const buffer = Buffer.allocUnsafe(
              Math.min(CHUNK_BYTES, end - position),
            );
            return files
              .useOwnedHandle(handleId, (file) => file.read(buffer, position))
              .pipe(
                Effect.flatMap((bytesRead) => {
                  if (bytesRead === 0)
                    return Effect.fail(
                      new FileStreamTruncated({
                        message: "File ended before the requested range",
                        handleId,
                        position,
                      }),
                    );
                  position += bytesRead;
                  return Effect.succeed(
                    new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead),
                  );
                }),
              );
          });
        return { ...response, readChunk };
      }).pipe(
        Effect.catchTag("FilesystemHandleRejected", () =>
          Effect.succeed({ status: 404 }),
        ),
      );

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        bindings.clear();
        tokenByViewHandle.clear();
        tokensByHandle.clear();
        tokensByView.clear();
      }),
    );
    yield* protocols.serve(FILE_STREAM_SCHEME, authorize, serve);
    yield* listen(files.handleClosed, ({ handleId }) => {
      for (const token of [...(tokensByHandle.get(handleId) ?? [])])
        revoke(token);
    });
    yield* listen(views.removed, ({ webContentsId }) => {
      for (const token of [...(tokensByView.get(webContentsId) ?? [])])
        revoke(token);
    });
    return { url } satisfies FileStreamUrls;
  }),
);
