import type { DaemonStatus } from "@edenapp/types";
import { testApp } from "../../support/apps";
import { gate, tick } from "../../support/async";
import { createTestEden, type TestEden } from "../../support/create-test-eden";

describe("daemon startup", () => {
  const appIds = ["com.example.a", "com.example.b", "com.example.c"] as const;
  const [first, second, third] = appIds;
  let eden: TestEden;

  beforeEach(async () => {
    eden = await createTestEden();
    const { effects, users, services } = eden.runtime;
    await effects.run(
      users.create({ username: "operator", name: "Operator", password: "pw" }),
    );
    for (const appId of appIds) {
      services.installedPackages.register(
        testApp(appId, {
          frontend: undefined,
          backend: { entry: "backend.js" },
        }),
      );
      await effects.run(
        services.daemons.updateDefinition({
          appId,
          enabled: true,
          runAs: { kind: "user", username: "operator" },
          restart: "on-failure",
        }),
      );
    }
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await eden.dispose();
  });

  /** Starts the enabled daemons as Eden's boot does. */
  function boot() {
    const { effects, services } = eden.runtime;
    const progress = { done: false };
    const finished = effects.run(services.daemons.initialize()).then(() => {
      progress.done = true;
    });
    return { progress, finished };
  }
  const report = (appId: string, message: unknown) =>
    eden.getBackendProcess(appId).emit("message", message);
  /** Resolves once this many backends have been forked. */
  function forked(count: number) {
    const reached = gate();
    const { utilityProcesses } = eden.platform;
    const fork = utilityProcesses.fork.bind(utilityProcesses);
    let forks = 0;
    jest.spyOn(utilityProcesses, "fork").mockImplementation((...args) => {
      const process = fork(...args);
      if (++forks === count) reached.release();
      return process;
    });
    return reached.promise;
  }
  function reaches(appId: string, state: DaemonStatus["state"]) {
    const reached = gate();
    const off = eden.runtime.services.daemons.changed.on(({ status }) => {
      if (status.appId !== appId || status.state !== state) return;
      off();
      reached.release();
    });
    return reached.promise;
  }
  async function states() {
    const { effects, services } = eden.runtime;
    const statuses: DaemonStatus[] = await effects.run(services.daemons.list());
    return Object.fromEntries(statuses.map((s) => [s.appId, s.state]));
  }

  it("starts enabled daemons together and waits for the last one", async () => {
    const allForked = forked(3);
    const { progress, finished } = boot();
    await allForked;

    const othersActive = Promise.all([
      reaches(second, "active"),
      reaches(third, "active"),
    ]);
    report(third, { type: "backend-ready" });
    report(second, { type: "backend-ready" });
    await othersActive;
    await tick();
    expect(await states()).toEqual({
      [first]: "starting",
      [second]: "active",
      [third]: "active",
    });
    expect(progress.done).toBe(false);

    report(first, { type: "backend-ready" });
    await finished;
    expect((await states())[first]).toBe("active");
  });

  it("starts the others when one daemon fails", async () => {
    const allForked = forked(3);
    const { finished } = boot();
    await allForked;
    const failed = reaches(first, "backoff");
    report(first, { type: "backend-error", error: "No configuration" });
    await failed;
    report(second, { type: "backend-ready" });
    report(third, { type: "backend-ready" });
    await finished;
    expect(await states()).toEqual({
      [first]: "backoff",
      [second]: "active",
      [third]: "active",
    });
  });
});
