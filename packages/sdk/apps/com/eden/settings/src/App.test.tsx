import type { EventData } from "@edenapp/types";
import type { EdenAPI } from "@edenapp/types/ipc";
import { fireEvent, render, waitFor } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Settings app transport", () => {
  it("sends cloneable brightness parameters from the reconciled panel", async () => {
    let brightness = 100;
    const received: unknown[] = [];
    const shellCommand = vi.fn(async (command: string, args: unknown) => {
      const request = structuredClone(args) as {
        invocation: { params: { output: string }; value: number };
      };
      if (command === "system/branding") return { name: "Eden" };
      if (command === "settings/panels") {
        return {
          panels: [{ id: "vendor.display", title: "Display", source: "host" }],
        };
      }
      if (command === "settings/panel") {
        return {
          panel: {
            id: "vendor.display",
            title: "Display",
            source: "host",
            renderer: "generic",
            view: {
              sections: [
                {
                  id: "brightness",
                  nodes: [
                    {
                      kind: "input",
                      input: "range",
                      id: "panel",
                      label: "Panel brightness",
                      value: brightness,
                      validation: { min: 0, max: 100, step: 1 },
                      action: {
                        actionId: "set-brightness",
                        params: { output: "eDP-1" },
                      },
                    },
                  ],
                },
              ],
            },
            actions: [{ id: "set-brightness", authorized: true }],
          },
        };
      }
      if (command === "settings/action") {
        received.push(request.invocation);
        brightness = request.invocation.value;
        return { success: true };
      }
      throw new Error(`Unexpected command ${command}`);
    });
    window.edenAPI = {
      shellCommand,
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      getLaunchArgs: () => [],
    } as unknown as EdenAPI;

    const view = render(() => <App />);
    await waitFor(() => expect(view.getByText("Display")).toBeTruthy());
    await fireEvent.click(view.getByText("Display"));
    await waitFor(() =>
      expect(view.getByText("Panel brightness")).toBeTruthy(),
    );
    const slider = view.getByLabelText("Panel brightness") as HTMLInputElement;
    await fireEvent.input(slider, { target: { value: "45" } });
    await fireEvent.change(slider);
    await waitFor(() =>
      expect(received).toEqual([{ params: { output: "eDP-1" }, value: 45 }]),
    );
    await waitFor(() => expect(slider.value).toBe("45"));
    expect(view.queryByRole("alert")).toBeNull();
  });

  it("refreshes selected state and clears a panel removed from the catalog", async () => {
    let catalog = [
      {
        id: "eden.general",
        title: "General",
        source: "eden" as const,
      },
    ];
    let changed:
      | ((event?: EventData<"settings/panels-changed">) => void)
      | undefined;
    let panelReads = 0;
    let catalogReads = 0;
    let panelValue = false;
    let holdPanelRefresh = false;
    let releasePanelRefresh: (() => void) | undefined;
    const shellCommand = vi.fn(async (command: string) => {
      if (command === "system/branding") return { name: "Eden" };
      if (command === "settings/panels") {
        catalogReads += 1;
        return { panels: catalog };
      }
      if (command === "settings/panel") {
        panelReads += 1;
        if (holdPanelRefresh) {
          await new Promise<void>((resolve) => {
            releasePanelRefresh = resolve;
          });
        }
        return {
          panel: {
            id: "eden.general",
            title: "General",
            source: "eden",
            renderer: "generic",
            view: {
              sections: [
                {
                  id: "main",
                  nodes: [
                    {
                      kind: "toggle",
                      id: "enabled",
                      label: "Enabled",
                      value: panelValue,
                      action: { actionId: "toggle" },
                    },
                  ],
                },
              ],
            },
            actions: [{ id: "toggle", authorized: true }],
          },
        };
      }
      if (command === "settings/action") return { success: true };
      throw new Error(`Unexpected command ${command}`);
    });
    window.edenAPI = {
      shellCommand,
      subscribe: vi.fn(async (_event, callback) => {
        changed = callback as (
          event?: EventData<"settings/panels-changed">,
        ) => void;
      }),
      unsubscribe: vi.fn(),
      isEventSupported: vi.fn(async () => true),
      getLaunchArgs: () => [],
    } as unknown as EdenAPI;

    const view = render(() => <App />);
    await waitFor(() => expect(view.getByText("General")).toBeTruthy());
    await fireEvent.click(view.getByText("General"));
    await waitFor(() => expect(view.getByText("Enabled")).toBeTruthy());

    const toggle = view.container.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    if (!toggle) throw new Error("Expected generated toggle");
    holdPanelRefresh = true;
    void fireEvent.change(toggle, { target: { checked: true } });
    await waitFor(() => expect(panelReads).toBeGreaterThan(1));
    expect(view.getByText("Enabled")).toBeTruthy();
    expect(view.container.textContent).not.toContain("Loading");
    holdPanelRefresh = false;
    releasePanelRefresh?.();
    await waitFor(() =>
      expect(
        view.container.querySelector<HTMLInputElement>(
          'input[type="checkbox"]',
        ),
      ).toBe(toggle),
    );
    expect(shellCommand).toHaveBeenCalledWith(
      "settings/action",
      expect.objectContaining({
        panelId: "eden.general",
        actionId: "toggle",
        invocation: { value: true },
      }),
      undefined,
    );

    const panelReadsBeforeInvalidation = panelReads;
    const catalogReadsBeforeInvalidation = catalogReads;
    await changed?.({ reason: "state", panelId: "vendor.other" });
    expect(panelReads).toBe(panelReadsBeforeInvalidation);
    expect(catalogReads).toBe(catalogReadsBeforeInvalidation);

    panelValue = true;
    await changed?.({ reason: "state", panelId: "eden.general" });
    await waitFor(() => expect(toggle.checked).toBe(true));
    expect(
      view.container.querySelector<HTMLInputElement>('input[type="checkbox"]'),
    ).toBe(toggle);
    expect(catalogReads).toBe(catalogReadsBeforeInvalidation);

    catalog = [];
    await changed?.({ reason: "catalog" });
    await waitFor(() =>
      expect(view.container.textContent).not.toContain("Enabled"),
    );
  });
});

describe("Settings app reads", () => {
  type Resource = "panel" | "catalog";

  const createHost = () => {
    const reads = { panel: 0, catalog: 0 };
    const inFlight = { panel: 0, catalog: 0 };
    const maxInFlight = { panel: 0, catalog: 0 };
    const held: Array<() => void> = [];
    const state = {
      enabled: false,
      hold: false,
      generalTitle: "General",
      hung: new Set<string>(),
    };
    let changed:
      | ((event?: EventData<"settings/panels-changed">) => Promise<void>)
      | undefined;

    const read = async <T,>(resource: Resource, answer: () => T) => {
      reads[resource] += 1;
      inFlight[resource] += 1;
      maxInFlight[resource] = Math.max(
        maxInFlight[resource],
        inFlight[resource],
      );
      // The response describes host state when the read starts.
      const response = answer();
      try {
        if (state.hold) {
          await new Promise<void>((release) => {
            held.push(release);
          });
        }
        return response;
      } finally {
        inFlight[resource] -= 1;
      }
    };

    const panel = (id: string, title: string, enabled: boolean) => ({
      panel: {
        id,
        title,
        source: "eden",
        renderer: "generic",
        view: {
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "toggle",
                  id: "enabled",
                  label: `${title} enabled`,
                  value: enabled,
                  action: { actionId: "toggle" },
                },
              ],
            },
          ],
        },
        actions: [{ id: "toggle", authorized: true }],
      },
    });

    window.edenAPI = {
      shellCommand: vi.fn(async (command: string, args: unknown) => {
        if (command === "system/branding") return { name: "Eden" };
        if (command === "settings/panels") {
          return read("catalog", () => ({
            panels: [
              { id: "eden.general", title: state.generalTitle, source: "eden" },
              { id: "eden.sound", title: "Sound", source: "eden" },
            ],
          }));
        }
        if (command === "settings/panel") {
          const { panelId } = args as { panelId: string };
          if (state.hung.has(panelId)) return new Promise(() => {});
          return read("panel", () =>
            panelId === "eden.sound"
              ? panel(panelId, "Sound", false)
              : panel(panelId, "General", state.enabled),
          );
        }
        if (command === "settings/action") {
          state.enabled = (
            args as { invocation: { value: boolean } }
          ).invocation.value;
          return { success: true };
        }
        throw new Error(`Unexpected command ${command}`);
      }),
      subscribe: vi.fn(async (_event, callback) => {
        changed = callback as typeof changed;
      }),
      unsubscribe: vi.fn(),
      isEventSupported: vi.fn(async () => true),
      getLaunchArgs: () => [],
    } as unknown as EdenAPI;

    return {
      reads,
      maxInFlight,
      held,
      state,
      invalidate: (event: EventData<"settings/panels-changed">) =>
        void changed?.(event),
      subscribed: () => changed !== undefined,
    };
  };

  const openPanel = async (host: ReturnType<typeof createHost>) => {
    const view = render(() => <App />);
    await waitFor(() => expect(host.subscribed()).toBe(true));
    await fireEvent.click(view.getByText("General"));
    await waitFor(() => expect(view.getByText("General enabled")).toBeTruthy());
    const toggle = () =>
      view.container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    return { view, toggle };
  };

  it.each([
    [
      "panel",
      { reason: "state", panelId: "eden.general" },
      (view: ReturnType<typeof render>) =>
        view.container.querySelector<HTMLInputElement>('input[type="checkbox"]')
          ?.checked === true,
    ],
    [
      "catalog",
      { reason: "catalog" },
      (view: ReturnType<typeof render>) =>
        view.queryByText("General settings") !== null,
    ],
  ] as const)(
    "shares one queued %s read among invalidations made during a read",
    async (resource, event, showsLatest) => {
      const host = createHost();
      const { view } = await openPanel(host);
      const before = host.reads[resource];

      host.state.hold = true;
      host.invalidate(event);
      await waitFor(() => expect(host.held).toHaveLength(1));
      host.state.enabled = true;
      host.state.generalTitle = "General settings";
      host.invalidate(event);
      host.invalidate(event);
      host.invalidate(event);
      await Promise.resolve();
      expect(host.reads[resource]).toBe(before + 1);

      host.state.hold = false;
      host.held.shift()?.();
      await waitFor(() => expect(showsLatest(view)).toBe(true));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(host.reads[resource]).toBe(before + 2);
      expect(host.maxInFlight[resource]).toBe(1);
      expect(showsLatest(view)).toBe(true);
    },
  );

  it("shows another panel while a read of the previous panel is pending", async () => {
    const host = createHost();
    host.state.hung.add("eden.general");
    const view = render(() => <App />);
    await waitFor(() => expect(host.subscribed()).toBe(true));
    await fireEvent.click(view.getByText("General"));

    await fireEvent.click(view.getByText("Sound"));
    await waitFor(() => expect(view.getByText("Sound enabled")).toBeTruthy());
  });

  it("reads the panel again after an action instead of using an older read", async () => {
    const host = createHost();
    const { toggle } = await openPanel(host);
    const before = host.reads.panel;

    host.state.hold = true;
    host.invalidate({ reason: "state", panelId: "eden.general" });
    await waitFor(() => expect(host.held).toHaveLength(1));
    const checkbox = toggle();
    if (!checkbox) throw new Error("Expected generated toggle");
    void fireEvent.change(checkbox, { target: { checked: true } });
    await waitFor(() => expect(host.state.enabled).toBe(true));

    host.state.hold = false;
    host.held.shift()?.();
    await waitFor(() => expect(host.reads.panel).toBe(before + 2));
    await waitFor(() => expect(toggle()?.checked).toBe(true));
  });
});
