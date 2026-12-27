import type { AppManifest } from "@edenapp/types";
import { expect, it } from "vitest";
import { appAccess } from "./access";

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
    lines: ["filesWrite", "filesRead", "filesPath"],
    unknown: [],
  });
});

it("reports requests that it cannot describe instead of hiding them", () => {
  expect(
    appAccess(app({ permissions: ["fs/read", "fs/format", "robots/*"] })),
  ).toEqual({
    kind: "listed",
    lines: ["filesRead"],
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
  ).toEqual({ kind: "listed", lines: ["power", "packages"], unknown: [] });
});

it("never lists limits for an app that Eden does not limit", () => {
  expect(
    appAccess(app({ backend: { entry: "main.js" }, permissions: ["fs/read"] })),
  ).toEqual({ kind: "full" });
  expect(appAccess(app({ permissions: ["fs/read", "*"] }))).toEqual({
    kind: "everything",
  });
});
