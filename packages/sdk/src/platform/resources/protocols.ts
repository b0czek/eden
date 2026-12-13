import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import type * as Scope from "effect/Scope";
import type {
  PlatformProtocolRequest,
  PlatformProtocolResponse,
  ResourceProtocolPort,
} from "../ports/types";

/**
 * A protocol response. `readChunk` streams the body: each execution returns
 * the next chunk, and `undefined` ends the body.
 */
export interface ResourceResponse
  extends Omit<PlatformProtocolResponse, "body"> {
  readChunk?: () => Effect.Effect<Uint8Array | undefined, Error>;
}

export interface ResourceProtocols {
  // @eden-effect-next-line unresolved-requirements -- Protocol registration belongs to the caller-owned acquisition scope.
  serve(
    scheme: string,
    authorize: (request: PlatformProtocolRequest) => boolean,
    handler: (
      request: PlatformProtocolRequest,
    ) => Effect.Effect<ResourceResponse, Error>,
  ): Effect.Effect<void, Error, Scope.Scope>;
}

/** Own resource requests and body reads at the platform's Promise callback boundary. */
export function createResourceProtocols(
  protocols: ResourceProtocolPort,
): ResourceProtocols {
  return {
    serve: (scheme, authorize, handler) =>
      Effect.gen(function* () {
        const run = yield* FiberSet.makeRuntimePromise();
        const respond = async (
          request: PlatformProtocolRequest,
        ): Promise<PlatformProtocolResponse> => {
          const { readChunk, ...response } = await run(handler(request));
          if (!readChunk) return response;
          // Pull one bounded chunk only when the consumer asks for more data.
          const body = new ReadableStream<Uint8Array>(
            {
              pull: async (controller) => {
                const chunk = await run(readChunk());
                if (chunk === undefined) controller.close();
                else controller.enqueue(chunk);
              },
            },
            { highWaterMark: 0 },
          );
          return { ...response, body };
        };
        yield* Effect.acquireRelease(
          Effect.try(() => protocols.handle(scheme, authorize, respond)),
          () => Effect.sync(() => protocols.unhandle(scheme)),
        );
      }),
  };
}
