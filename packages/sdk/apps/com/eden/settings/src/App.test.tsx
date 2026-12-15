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

  it("shows the panel the host requests at launch and while running", async () => {
    let requested: ((event: { panelId: string }) => void) | undefined;
    const panel = (id: string) => ({
      panel: {
        id,
        title: id,
        source: "host",
        renderer: "generic",
        view: {
          sections: [
            {
              id: "main",
              nodes: [
                { kind: "status", id: "s", label: `${id} panel`, value: "" },
              ],
            },
          ],
        },
        actions: [],
      },
    });
    window.edenAPI = {
      shellCommand: vi.fn(async (command: string, args: unknown) => {
        if (command === "system/branding") return { name: "Eden" };
        if (command === "settings/panels")
          return {
            panels: [
              { id: "vendor.updates", title: "Updates", source: "host" },
              { id: "vendor.network", title: "Network", source: "host" },
            ],
          };
        return panel((args as { panelId: string }).panelId);
      }),
      subscribe: vi.fn(async (event, callback) => {
        if (event === "settings/panel-requested")
          requested = callback as typeof requested;
      }),
      unsubscribe: vi.fn(),
      getLaunchArgs: () => ["--panel", "vendor.updates"],
    } as unknown as EdenAPI;

    const view = render(() => <App />);
    await view.findByText("vendor.updates panel");
    await waitFor(() => expect(requested).toBeDefined());
    requested?.({ panelId: "vendor.network" });
    await view.findByText("vendor.network panel");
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
      subscribe: vi.fn(async (event, callback) => {
        if (event !== "settings/panels-changed") return;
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
  const createHost = () => {
    const host = { reads: 0, inFlight: 0, maxInFlight: 0, version: 1 };
    const held: Array<() => void> = [];
    const hung = new Set<string>();
    let hold = false;
    let changed: ((event: unknown) => Promise<void>) | undefined;

    const panel = (id: string, label: string) => ({
      panel: {
        id,
        title: id,
        source: "eden",
        renderer: "generic",
        view: {
          sections: [
            {
              id: "main",
              nodes: [{ kind: "toggle", id: "on", label, value: false }],
            },
          ],
        },
        actions: [],
      },
    });

    window.edenAPI = {
      shellCommand: vi.fn(async (command: string, args: unknown) => {
        if (command === "system/branding") return { name: "Eden" };
        if (command === "settings/panels") {
          return {
            panels: [
              { id: "eden.general", title: "General", source: "eden" },
              { id: "eden.sound", title: "Sound", source: "eden" },
            ],
          };
        }
        const { panelId } = args as { panelId: string };
        if (hung.has(panelId)) return new Promise(() => {});
        if (panelId === "eden.sound") return panel(panelId, "Sound panel");
        host.reads += 1;
        host.inFlight += 1;
        host.maxInFlight = Math.max(host.maxInFlight, host.inFlight);
        const response = panel(panelId, `General v${host.version}`);
        if (hold) await new Promise<void>((release) => held.push(release));
        host.inFlight -= 1;
        return response;
      }),
      subscribe: vi.fn(async (event, callback) => {
        if (event === "settings/panels-changed")
          changed = callback as typeof changed;
      }),
      unsubscribe: vi.fn(),
      isEventSupported: vi.fn(async () => true),
      getLaunchArgs: () => [],
    } as unknown as EdenAPI;

    const view = render(() => <App />);
    const invalidate = () =>
      void changed?.({ reason: "state", panelId: "eden.general" });
    const setHold = (value: boolean) => {
      hold = value;
    };
    return { host, held, hung, view, invalidate, setHold };
  };

  it("collapses a burst of panel invalidations into one trailing read", async () => {
    const { host, held, view, invalidate, setHold } = createHost();
    await fireEvent.click(await view.findByText("General"));
    await view.findByText("General v1");
    const before = host.reads;

    setHold(true);
    invalidate();
    await waitFor(() => expect(held).toHaveLength(1));
    host.version = 2;
    invalidate();
    invalidate();
    invalidate();
    setHold(false);
    held.shift()?.();

    await view.findByText("General v2");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(host.reads).toBe(before + 2);
    expect(host.maxInFlight).toBe(1);
  });

  it("shows another panel while a read of the previous panel is pending", async () => {
    const { hung, view } = createHost();
    hung.add("eden.general");
    await fireEvent.click(await view.findByText("General"));
    await fireEvent.click(view.getByText("Sound"));
    await view.findByText("Sound panel");
  });
});

describe("Settings app actions", () => {
  // Panels "a" and "b" have the same layout, so their controls have the same
  // instance paths. Actions wait until the test settles them.
  const createHost = () => {
    const pending: Array<(response: unknown) => void> = [];
    const panel = (id: string) => ({
      panel: {
        id,
        title: id,
        source: "eden",
        renderer: "generic",
        view: {
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "button",
                  id: "run",
                  label: `Run ${id}`,
                  action: { actionId: "run" },
                },
                {
                  kind: "button",
                  id: "other",
                  label: `Other ${id}`,
                  action: { actionId: "other" },
                },
              ],
            },
          ],
        },
        actions: [
          { id: "run", authorized: true },
          { id: "other", authorized: true },
        ],
      },
    });
    window.edenAPI = {
      shellCommand: vi.fn(async (command: string, args: unknown) => {
        if (command === "system/branding") return { name: "Eden" };
        if (command === "settings/panels") {
          return {
            panels: [
              { id: "a", title: "Panel A", source: "eden" },
              { id: "b", title: "Panel B", source: "eden" },
            ],
          };
        }
        const { panelId } = args as { panelId: string };
        if (command === "settings/panel") return panel(panelId);
        if (command === "settings/action") {
          return new Promise((settle) => pending.push(settle));
        }
        throw new Error(`Unexpected command ${command}`);
      }),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      getLaunchArgs: () => [],
    } as unknown as EdenAPI;

    const view = render(() => <App />);
    const open = async (title: string, control: string) => {
      await fireEvent.click(await view.findByText(title));
      return (await view.findByRole("button", {
        name: control,
      })) as HTMLButtonElement;
    };
    return { pending, view, open };
  };

  it("shows a running action as busy only on its own panel", async () => {
    const { pending, open } = createHost();
    await fireEvent.click(await open("Panel A", "Run a"));
    await waitFor(() => expect(pending).toHaveLength(1));

    expect((await open("Panel B", "Run b")).disabled).toBe(false);
    expect((await open("Panel A", "Run a")).disabled).toBe(true);
  });

  it("keeps an action failure with the panel visit it belongs to", async () => {
    const { pending, view, open } = createHost();
    await fireEvent.click(await open("Panel A", "Run a"));
    await waitFor(() => expect(pending).toHaveLength(1));

    await open("Panel B", "Run b");
    pending[0]?.({
      success: false,
      error: { code: "action_failed", message: "Failed." },
    });
    await new Promise((resolve) => setTimeout(resolve));
    expect(view.queryByRole("alert")).toBeNull();

    // An action that ended while the operator was away reports on return.
    const other = await open("Panel A", "Other a");
    expect(view.getByRole("alert")).toBeTruthy();

    // Another action's success leaves the failure in place.
    await fireEvent.click(other);
    await waitFor(() => expect(pending).toHaveLength(2));
    pending[1]?.({ success: true });
    await waitFor(() => expect(other.disabled).toBe(false));
    expect(view.getByRole("alert")).toBeTruthy();

    // Leaving the panel ends the visit and its failures.
    await open("Panel B", "Run b");
    await open("Panel A", "Run a");
    expect(view.queryByRole("alert")).toBeNull();
  });
});
