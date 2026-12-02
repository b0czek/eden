import type {
  RuntimeAppManifest,
  RuntimeDlcManifest,
  SettingsPanelAppsSnapshot,
  SettingsPanelValue,
} from "@edenapp/types";
import { fireEvent, render, waitFor, within } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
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
    const view = render(() => (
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
    const view = render(() => (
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

  it("keeps the uninstall question across a refresh and drops it when the app goes away", async () => {
    Object.defineProperty(window, "edenAPI", {
      configurable: true,
      value: { shellCommand: vi.fn(async () => ({ size: 42 })) },
    });
    const onAction = vi.fn(async () => ({ success: false }));
    const appsPanel = (
      apps: RuntimeAppManifest[],
    ): SettingsPanelAppsSnapshot => ({
      id: "eden.apps",
      title: "Apps",
      source: "eden",
      renderer: "apps",
      actions: [],
      data: {
        apps: apps.map((app) => ({
          manifest: app,
          hotReload: false,
          autostart: false,
        })),
        dlcs: [],
        development: false,
      } as unknown as SettingsPanelValue,
    });
    const [panel, setPanel] = createSignal(appsPanel([manifest]));
    const view = render(() => (
      <AppsTab
        panel={panel()}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    await fireEvent.click(view.getByText("Example"));
    const uninstall = () =>
      view.getByRole("button", { name: "Uninstall Application" });

    await fireEvent.click(uninstall());
    setPanel(appsPanel([{ ...manifest }]));
    const dialog = await view.findByRole("dialog");
    await fireEvent.click(
      within(dialog).getByRole("button", { name: "Uninstall Application" }),
    );
    expect(onAction).toHaveBeenCalledExactlyOnceWith(
      "apps/uninstall-package",
      "uninstall-package",
      { params: { packageId: manifest.id } },
    );

    await fireEvent.click(uninstall());
    await view.findByRole("dialog");
    setPanel(appsPanel([]));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    expect(onAction).toHaveBeenCalledOnce();
  });
});
