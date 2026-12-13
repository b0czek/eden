import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Permissions } from "../../core/ipc/permissions";
import { IpcTransport } from "../../core/ipc/transport";
import { Views } from "../../desktop/views/service";
import { RuntimeEnvironment } from "../../runtime/environment";
import { createResourceProtocols } from "../resources/protocols";
import { createFilesystemController } from "./controller-edenapi";
import { FilesystemViews } from "./ports";
import { Filesystem } from "./service";
import { FileStreamProtocols, FileStreamUrls } from "./stream-urls";

export const registerFilesystemApi = Effect.gen(function* () {
  const ipc = yield* IpcTransport;
  const permissions = yield* Permissions;
  permissions.registerEventPermission("fs/changed", "fs/read");
  permissions.registerEventPermission("fs/trash-changed", "fs/read");
  ipc.registerController(
    createFilesystemController(yield* Filesystem, yield* FileStreamUrls),
  );
});
export const FilesystemPortsLive = Layer.effectContext(
  Effect.gen(function* () {
    const views = yield* Views;
    return Context.make(FilesystemViews, {
      resolveViewId: views.getViewIdByWebContentsId,
      removed: views.viewRemoved,
    });
  }),
);
export const FileStreamPortsLive = Layer.effect(
  FileStreamProtocols,
  Effect.gen(function* () {
    const { platform } = yield* RuntimeEnvironment;
    return createResourceProtocols(platform.resources);
  }),
);
