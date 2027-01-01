import { randomBytes } from "node:crypto";
import * as path from "node:path";
import type { DlcResource } from "@edenapp/types";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { listen } from "../../core/events/scoped";
import { Views } from "../../desktop/views/service";
import { io } from "../../platform/filesystem/native-io";
import type { PlatformProtocolRequest } from "../../platform/ports/types";
import { packageContentType } from "../../platform/resources/content-types";
import type { ResourceProtocols } from "../../platform/resources/protocols";
import { parseResourceUrl } from "../../platform/resources/resource-url";
import { DLC_SCHEME } from "../../platform/resources/schemes";
import { createViewCapabilities } from "../../platform/resources/view-capabilities";
import { PackageCatalog } from "./catalog";

export interface DlcResources {
  list: (hostAppId: string, webContentsId?: number) => DlcResource[];
  createBackendBinding: (appId: string) => BackendDlcBinding;
  revokeBackend: (appId: string) => void;
}

export const DlcResources = Context.Service<"eden/DlcResources", DlcResources>(
  "eden/DlcResources",
);

const AUTHORITY = "resource";

export interface BackendDlcBinding {
  capability: string;
  roots: Record<string, string>;
}

export type DlcResourceProtocols = ResourceProtocols;
// @eden-effect-next-line unresolved-requirements -- Protocol registration belongs to the caller-owned acquisition scope.
export const DlcResourceProtocols = Context.Service<
  "eden/DlcResourceProtocols",
  DlcResourceProtocols
>("eden/DlcResourceProtocols");
export const DlcResourcesLive = Layer.effect(
  DlcResources,
  Effect.gen(function* () {
    const catalog = yield* PackageCatalog;
    const views = yield* Views;
    const protocols = yield* DlcResourceProtocols;
    const capabilities = createViewCapabilities();
    const backendBindings = new Map<string, BackendDlcBinding>();
    function list(hostAppId: string, webContentsId?: number): DlcResource[] {
      const manifests = catalog.dlcsForHost(hostAppId);
      if (webContentsId === undefined) {
        const binding =
          backendBindings.get(hostAppId) ?? createBackendBinding(hostAppId);
        return manifests.map((manifest) => ({
          manifest,
          rootUrl: rootUrl(binding.capability, manifest.id),
        }));
      }

      const capability = capabilities.issue(webContentsId, hostAppId);
      return manifests.map((manifest) => ({
        manifest,
        rootUrl: rootUrl(capability, manifest.id),
      }));
    }

    function createBackendBinding(appId: string): BackendDlcBinding {
      const roots = Object.fromEntries(
        catalog.dlcsForHost(appId).map((manifest) => {
          const root = catalog.getPath(manifest.id);
          if (!root) throw new Error(`DLC ${manifest.id} is not installed`);
          return [manifest.id, root];
        }),
      );
      const binding = {
        capability: randomBytes(32).toString("base64url"),
        roots,
      };
      backendBindings.set(appId, binding);
      return structuredClone(binding);
    }

    function revokeBackend(appId: string): void {
      backendBindings.delete(appId);
    }

    /** Find the DLC file of a URL whose capability opens that DLC. */
    function route(urlValue: string) {
      const url = parseResourceUrl(urlValue, DLC_SCHEME);
      if (url?.hostname !== AUTHORITY) return undefined;
      const [capability, dlcId, ...file] = url.segments;
      if (!capability || !dlcId) return undefined;
      const binding = capabilities.get(capability);
      if (!binding || catalog.getDlc(dlcId)?.hostAppId !== binding.target)
        return undefined;
      return { webContentsId: binding.webContentsId, dlcId, file };
    }

    function authorize(request: PlatformProtocolRequest): boolean {
      if (request.method !== "GET" && request.method !== "HEAD") return false;
      const target = route(request.url);
      return (
        target !== undefined && target.webContentsId === request.webContentsId
      );
    }

    const serve = Effect.fn(function* (request: PlatformProtocolRequest) {
      // Worker requests do not reach `authorize`, so check the URL here too.
      const target = route(request.url);
      if (!target || target.file.length === 0) return { status: 404 };
      return yield* Effect.gen(function* () {
        const filePath = yield* catalog.resolveContainedDlcPath(
          target.dlcId,
          path.join(...target.file),
        );
        const stat = yield* io.stat(filePath);
        if (!stat.isFile()) return { status: 404 };
        return {
          status: 200,
          filePath,
          headers: {
            "Content-Type": packageContentType(filePath),
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "cross-origin",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Expose-Headers":
              "Accept-Ranges, Content-Length, Content-Range",
            "Cache-Control": "private, max-age=31536000, immutable",
          },
        };
      }).pipe(Effect.catch(() => Effect.succeed({ status: 404 })));
    });

    function rootUrl(capability: string, dlcId: string): string {
      return `${DLC_SCHEME}://${AUTHORITY}/${capability}/${encodeURIComponent(dlcId)}/`;
    }

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        capabilities.clear();
        backendBindings.clear();
      }),
    );
    yield* protocols.serve(DLC_SCHEME, authorize, serve);
    yield* listen(views.viewRemoved, ({ webContentsId }) =>
      capabilities.revokeView(webContentsId),
    );
    return { list, createBackendBinding, revokeBackend };
  }),
);
