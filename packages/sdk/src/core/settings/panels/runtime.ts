import * as Effect from "effect/Effect";
import { FilePicker } from "../../../desktop/file-picker/service";
import { Filesystem } from "../../../platform/filesystem/service";
import { Volumes } from "../../../platform/filesystem/volumes/service";
import { ExecutionContext } from "../../execution/context";
import { I18n } from "../../i18n/service";
import { Permissions } from "../../ipc/permissions";
import { IpcTransport } from "../../ipc/transport";
import { createSettingsPanelsController } from "./controller-edenapi";
import { createSettingsPanelFileChooser } from "./file-input";
import { SettingsPanels } from "./service";

export const registerSettingsPanelsApi = Effect.gen(function* () {
  const services = {
    picker: yield* FilePicker,
    files: yield* Filesystem,
    volumes: yield* Volumes,
    execution: yield* ExecutionContext,
    i18n: yield* I18n,
  };
  (yield* Permissions).registerEventPermission(
    "settings/panels-changed",
    "settings/panels",
  );
  (yield* IpcTransport).registerController(
    createSettingsPanelsController(yield* SettingsPanels, (caller) =>
      createSettingsPanelFileChooser(services, caller),
    ),
  );
});
