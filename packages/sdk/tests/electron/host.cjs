const path = require("node:path");
const Effect = require("effect/Effect");
const Duration = require("effect/Duration");
const v = require("valibot");
const { createEdenHost } = require("../../dist/host.js");
const {
  createElectronPlatform,
} = require("../../dist/platform/electron/platform.js");
const { EDEN_SCHEMES } = require("../../dist/platform/resources/schemes.js");
const { createEdenRuntime } = require("../../dist/runtime/runtime.js");
const {
  defineController,
  operation,
} = require("../../dist/core/controllers/controller.js");

const platform = createElectronPlatform();
platform.resources.registerSchemes(EDEN_SCHEMES);
platform.application.appendCommandLineSwitch("enable-features", "V8CodeCache");
// Without a device, Chromium does not reach its permission decision.
platform.application.appendCommandLineSwitch(
  "use-fake-device-for-media-stream",
);
const config = {
  dataDirectory: process.env.EDEN_TEST_DATA_DIRECTORY,
  seedPath: process.env.EDEN_TEST_SEED_PATH,
  loginAppId: "",
  window: { title: "Eden Electron Integration" },
};
const runtime = createEdenRuntime({
  config,
  platform,
  paths: {
    dataDirectory: config.dataDirectory,
    distPath: path.join(process.cwd(), "dist"),
    appPath: platform.application.getAppPath(),
  },
});
const eden = createEdenHost({ runtime, application: platform.application });
const operationReleases = new Map();

globalThis.__edenIntegration = {
  Effect,
  releaseOperation: (name) => operationReleases.get(name)?.(),
  eden,
  runtime,
  execute: async (command, args) => {
    const { commands, sessionContext, operations } = runtime.services;
    const caller = { sessionId: sessionContext.getSessionId() };
    const result = await runtime.effects.run(
      commands.execute(command, args, caller),
    );
    return commands.getMode(command) === "operation"
      ? runtime.effects.run(operations.wait(result, caller))
      : result;
  },
};

eden.whenReady().then(
  () => {
    registerFixtureController();
    console.log("EDEN_INTEGRATION_READY");
  },
  (error) => {
    console.error("EDEN_INTEGRATION_FAILED", error);
    process.exitCode = 1;
  },
);

// A fixture operation performs real I/O after a long phase, exercising both
// transports independently of subsystem-specific elapsed time.
function registerFixtureController() {
  runtime.services.commands.registerController(
    defineController("integration", {
      commands: {
        delayed: operation({
          permission: "operation",
          input: v.object({ name: v.picklist(["renderer", "backend"]) }),
          prepare:
            ({ name }) =>
            (reporter) =>
              Effect.gen(function* () {
                const released = new Promise((resolve) =>
                  operationReleases.set(name, resolve),
                );
                reporter.update("waiting-for-fixture");
                yield* Effect.sleep(Duration.seconds(31));
                yield* Effect.promise(() => released);
                operationReleases.delete(name);
                reporter.update("writing-fixture");
                yield* runtime.services.filesystem.writeFile(
                  { volume: "home", path: `/operation-${name}.txt` },
                  name,
                );
                return { name };
              }),
        }),
      },
    }),
  );
}
