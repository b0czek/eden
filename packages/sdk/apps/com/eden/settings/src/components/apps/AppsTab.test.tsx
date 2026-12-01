import type {
  RuntimeAppManifest,
  RuntimeDlcManifest,
  SettingsPanelValue,
} from "@edenapp/types";
import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import type { JSX } from "solid-js";
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { ActionConfirmationProvider } from "../../actionConfirmation";
import type { LoadedPanel } from "../../types";
import AppsTab from "./AppsTab";

const manifest = {
  id: "com.example.app",
  name: "Example",
  version: "1.0.0",
  isPrebuilt: false,
  isDevelopment: false,
  isCore: false,
  isRestricted: false,
  resolvedGrants: [],
} as unknown as RuntimeAppManifest;

const renderWithDialogs = (ui: () => JSX.Element) =>
  render(ui, { wrapper: ActionConfirmationProvider });

describe("AppsTab", () => {
  it("loads an app size only after that app is selected", async () => {
    const shellCommand = vi.fn(async () => ({ size: 42 }));
    Object.defineProperty(window, "edenAPI", {
      configurable: true,
      value: { shellCommand },
    });
    const [busy] = createSignal(new Set<string>());
    const panel: LoadedPanel = {
      id: "eden.apps",
      title: "Apps",
      source: "eden",
      renderer: "apps",
      actions: [],
      data: {
        apps: [{ manifest, hotReload: false, autostart: false }],
        development: false,
      } as unknown as SettingsPanelValue,
    };
    const view = renderWithDialogs(() => (
      <AppsTab
        panel={panel}
        busyActions={busy}
        onAction={vi.fn(async () => ({ success: true }))}
      />
    ));

    expect(shellCommand).not.toHaveBeenCalled();
    await fireEvent.click(view.getByText("Example"));
    await waitFor(() =>
      expect(shellCommand).toHaveBeenCalledWith(
        "package/get-size",
        {
          packageId: manifest.id,
        },
        undefined,
      ),
    );
  });

  it("shows DLC details without app-only controls", async () => {
    const dlc: RuntimeDlcManifest = {
      kind: "dlc",
      id: "com.example.theme",
      name: "Example Theme",
      version: "2.0.0",
      hostAppId: manifest.id,
      contributions: [{ extensionPoint: "themes", requires: "^1.0.0" }],
      isPrebuilt: false,
    };
    Object.defineProperty(window, "edenAPI", {
      configurable: true,
      value: { shellCommand: vi.fn(async () => ({ size: 42 })) },
    });
    const [busy] = createSignal(new Set<string>());
    const panel: LoadedPanel = {
      id: "eden.apps",
      title: "Apps",
      source: "eden",
      renderer: "apps",
      actions: [],
      data: {
        apps: [{ manifest, hotReload: false, autostart: false }],
        dlcs: [{ manifest: dlc }],
        development: true,
      } as unknown as SettingsPanelValue,
    };
    const view = renderWithDialogs(() => (
      <AppsTab
        panel={panel}
        busyActions={busy}
        onAction={vi.fn(async () => ({ success: true }))}
      />
    ));

    expect(view.getByText("DLC")).toBeTruthy();
    await fireEvent.click(view.getByText("Example Theme"));
    expect(view.getByText("themes · ^1.0.0")).toBeTruthy();
    expect(view.queryByText("Autostart")).toBeNull();
    expect(view.queryByText("Hot Reload")).toBeNull();
  });
});
