import * as path from "node:path";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { io } from "../../platform/filesystem/native-io";
import { assertExistingPathWithin } from "../../platform/filesystem/path-containment";
import type {
  PlatformProtocolRequest,
  PlatformWebContents,
} from "../../platform/ports/types";
import { packageContentType } from "../../platform/resources/content-types";
import type { ResourceProtocols } from "../../platform/resources/protocols";
import { parseResourceUrl } from "../../platform/resources/resource-url";
import { APP_SCHEME } from "../../platform/resources/schemes";
import { createViewCapabilities } from "../../platform/resources/view-capabilities";
import { DistPath } from "../../runtime/inputs";
import { PackageCatalog } from "./catalog";

type FrontendContents = Pick<PlatformWebContents, "id" | "loadURL" | "once">;

/**
 * Loads the pages of installed apps and of Eden itself. Each app has its own
 * origin, and its address serves only files inside its package folder.
 */
export interface AppFrontends {
  /** Load a file of the app's package into a web contents. */
  load(contents: FrontendContents, appId: string, entry: string): Promise<void>;
  loadSystemPage(contents: FrontendContents, page: SystemPage): Promise<void>;
}

export const AppFrontends = Context.Service<"eden/AppFrontends", AppFrontends>(
  "eden/AppFrontends",
);

export type AppFrontendProtocols = ResourceProtocols;
// @eden-effect-next-line unresolved-requirements -- Protocol registration belongs to the caller-owned acquisition scope.
export const AppFrontendProtocols = Context.Service<
  "eden/AppFrontendProtocols",
  AppFrontendProtocols
>("eden/AppFrontendProtocols");

/** Pages of Eden itself. Each has its own origin, thus its own zoom. */
type SystemPage = "foundation" | "keyboard";
/** The target of a system page. It is not a valid app ID. */
const systemTarget = (page: SystemPage) => `${page}._`;

/**
 * The host name of an app. URL parsers read a host that ends in a number as an
 * IPv4 address, so such an ID gets a last label that no ID can contain.
 */
export function appHostname(appId: string): string {
  return /(?:^|\.)(?:\d+|0x[\da-f]*)\.*$/.test(appId) ? `${appId}._` : appId;
}

export const AppFrontendsLive = Layer.effect(
  AppFrontends,
  Effect.gen(function* () {
    const catalog = yield* PackageCatalog;
    const protocols = yield* AppFrontendProtocols;
    const distPath = yield* DistPath;
    const sdkPath = path.join(__dirname, "../..");
    const systemPages = {
      foundation: {
        entry: "foundation/foundation.html",
        root: distPath,
        folders: ["foundation", "edencss"],
      },
      keyboard: {
        entry: "keyboard-ui/index.html",
        root: sdkPath,
        folders: ["keyboard-ui"],
      },
    };
    const systemPageByTarget = new Map([
      [systemTarget("foundation"), systemPages.foundation],
      [systemTarget("keyboard"), systemPages.keyboard],
    ]);
    const capabilities = createViewCapabilities();

    function open(contents: FrontendContents, target: string, file: string) {
      const { id } = contents;
      if (!capabilities.hasView(id))
        contents.once("destroyed", () => capabilities.revokeView(id));
      const capability = capabilities.issue(id, target);
      const filePath = path.posix
        .normalize(`/${file.replaceAll("\\", "/")}`)
        .split("/")
        .map(encodeURIComponent)
        .join("/");
      return contents.loadURL(
        `${APP_SCHEME}://${appHostname(target)}/${capability}${filePath}`,
      );
    }

    /** Find the target and file of a URL whose capability is valid. */
    function route(urlValue: string) {
      const url = parseResourceUrl(urlValue, APP_SCHEME);
      if (!url) return undefined;
      const [capability, ...file] = url.segments;
      const binding = capability ? capabilities.get(capability) : undefined;
      if (!binding || file.length === 0) return undefined;
      if (url.hostname !== appHostname(binding.target)) return undefined;
      return { ...binding, file };
    }

    function authorize(request: PlatformProtocolRequest): boolean {
      if (request.method !== "GET" && request.method !== "HEAD") return false;
      const target = route(request.url);
      return (
        target !== undefined && target.webContentsId === request.webContentsId
      );
    }

    const resolveFile = Effect.fn(function* (target: string, file: string[]) {
      const page = systemPageByTarget.get(target);
      if (!page)
        return yield* catalog.resolveContainedPath(target, path.join(...file));
      if (!page.folders.includes(file[0])) return undefined;
      const filePath = path.join(page.root, ...file);
      yield* assertExistingPathWithin(page.root, filePath);
      return filePath;
    });

    const serve = Effect.fn(function* (request: PlatformProtocolRequest) {
      // Worker requests do not reach `authorize`, so check the URL here too.
      const target = route(request.url);
      if (!target) return { status: 404 };
      return yield* Effect.gen(function* () {
        const filePath = yield* resolveFile(target.target, target.file);
        if (!filePath || !(yield* io.stat(filePath)).isFile())
          return { status: 404 };
        return {
          status: 200,
          filePath,
          headers: {
            "Content-Type": packageContentType(filePath),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-cache",
          },
        };
      }).pipe(Effect.catch(() => Effect.succeed({ status: 404 })));
    });

    yield* Effect.addFinalizer(() => Effect.sync(capabilities.clear));
    yield* protocols.serve(APP_SCHEME, authorize, serve);
    return {
      load: open,
      loadSystemPage: (contents, page) =>
        open(contents, systemTarget(page), systemPages[page].entry),
    } satisfies AppFrontends;
  }),
);
