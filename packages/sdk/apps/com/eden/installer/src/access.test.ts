import type { AppManifest } from "@edenapp/types";
import { expect, it } from "vitest";
import { appAccess, remoteHost } from "./access";

const app = (more: Partial<AppManifest>): AppManifest => ({
  id: "com.example.app",
  name: "App",
  version: "1.0.0",
  frontend: { entry: "index.html" },
  ...more,
});

it("describes a namespace wildcard with everything that it unlocks", () => {
  expect(appAccess(app({ permissions: ["fs/*"] }))).toEqual({
    kind: "listed",
    lines: ["filesWrite", "filesRead", "filesPath", "network"],
    unknown: [],
  });
});

it("reports requests that it cannot describe instead of hiding them", () => {
  expect(
    appAccess(app({ permissions: ["fs/read", "fs/format", "robots/*"] })),
  ).toEqual({
    kind: "listed",
    lines: ["filesRead", "network"],
    unknown: ["fs/format", "robots/*"],
  });
});

it("includes what the app can get through user grants", () => {
  expect(
    appAccess(
      app({
        grants: [
          { scope: "preset", preset: "package/manage" },
          { id: "power", label: "Power", permissions: ["system/power"] },
        ],
      }),
    ),
  ).toEqual({
    kind: "listed",
    lines: ["power", "packages", "network"],
    unknown: [],
  });
});

it("names everything that a preset unlocks", () => {
  expect(
    appAccess(
      app({ grants: [{ scope: "preset", preset: "shortcut/manage" }] }),
    ),
  ).toMatchObject({ lines: expect.arrayContaining(["shortcutsRead"]) });
  expect(
    appAccess(app({ grants: [{ scope: "preset", preset: "daemon/manage" }] })),
  ).toMatchObject({ lines: expect.arrayContaining(["appsRead"]) });
});

it("lists only the network for local and remote apps that ask for nothing", () => {
  expect(appAccess(app({}))).toMatchObject({ lines: ["network"] });
  const remote = app({ frontend: { entry: "https://user@example.com/a" } });
  expect(appAccess(remote)).toMatchObject({ lines: ["network"] });
  expect(remoteHost(remote)).toBe("example.com");
});

it("never lists limits for an app that Eden does not limit", () => {
  expect(
    appAccess(app({ backend: { entry: "main.js" }, permissions: ["fs/read"] })),
  ).toEqual({ kind: "full" });
  expect(appAccess(app({ permissions: ["fs/read", "*"] }))).toEqual({
    kind: "everything",
  });
});
