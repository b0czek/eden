import * as Effect from "effect/Effect";
import { Filesystem } from "../../../platform/filesystem/service";
import { Volumes } from "../../../platform/filesystem/volumes/service";
import { ExecutionContext } from "../../execution/context";
import { Permissions } from "../../ipc/permissions";
import { IpcTransport } from "../../ipc/transport";
import { createSettingsPanelsController } from "./controller-edenapi";
import { createSettingsPanelFileResolver } from "./file-input";
import { SettingsPanels } from "./service";

export const registerSettingsPanelsApi = Effect.gen(function* () {
  const resolveFile = createSettingsPanelFileResolver({
    files: yield* Filesystem,
    volumes: yield* Volumes,
    execution: yield* ExecutionContext,
  });
  (yield* Permissions).registerEventPermission(
    "settings/panels-changed",
    "settings/panels",
  );
  (yield* IpcTransport).registerController(
    createSettingsPanelsController(yield* SettingsPanels, resolveFile),
  );
});
