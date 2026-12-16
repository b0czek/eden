import type {
  ActionInfo,
  InputSource,
  ShortcutActionBindings,
} from "@edenapp/types";
import { fireEvent, render, waitFor, within } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import ShortcutsTab from "./ShortcutsTab";

const mill = { appId: "app.mill", name: "Mill" };
const actions: ActionInfo[] = [
  {
    id: "app.mill/cycle-start",
    owner: mill,
    label: "Cycle start",
    available: true,
  },
  {
    id: "app.mill/feed-hold",
    owner: mill,
    label: "Feed hold",
    available: true,
  },
  {
    id: "eden/open/app.mill",
    owner: { appId: "eden", name: "Eden" },
    label: "Mill",
    available: true,
  },
];
const panelSource: InputSource = {
  id: "app.bridge/panel",
  appId: "app.bridge",
  label: "Operator panel",
  keys: [{ id: "start", label: "Start" }],
  online: false,
};
const bindings: ShortcutActionBindings[] = [
  {
    actionId: "app.mill/cycle-start",
    broken: false,
    bindings: [
      {
        trigger: { source: "app.bridge/panel", key: "start" },
        origin: "override",
        offline: true,
      },
    ],
    lostDefaults: [],
  },
  {
    actionId: "app.mill/feed-hold",
    broken: false,
    bindings: [
      { trigger: { source: "keyboard", key: "Ctrl+R" }, origin: "override" },
    ],
    lostDefaults: [],
  },
];

function mount(set: (args: Record<string, unknown>) => unknown) {
  const listeners = new Map<string, (data: unknown) => void>();
  const shellCommand = vi.fn(
    async (command: string, args: Record<string, unknown>) => {
      switch (command) {
        case "action/list":
          return actions;
        case "shortcut/list":
          return bindings;
        case "shortcut/sources":
          return [panelSource];
        case "shortcut/set":
          return set(args);
        case "shortcut/capture":
          return { captureId: "capture-1" };
        default:
          return { success: true };
      }
    },
  );
  Object.defineProperty(window, "edenAPI", {
    configurable: true,
    value: {
      shellCommand,
      subscribe: vi.fn(async (event: string, callback: () => void) => {
        listeners.set(event, callback);
      }),
      unsubscribe: vi.fn(),
    },
  });
  const view = render(() => (
    <ShortcutsTab
      panel={{
        id: "eden.shortcuts",
        title: "Shortcuts",
        source: "eden",
        renderer: "shortcuts",
        actions: [],
      }}
    />
  ));
  const emit = (event: string, data: unknown) => listeners.get(event)?.(data);
  const commands = (name: string) =>
    shellCommand.mock.calls
      .filter(([command]) => command === name)
      .map(([, args]) => args);
  return { view, emit, commands };
}

describe("ShortcutsTab", () => {
  it("groups actions by owner and marks bindings to an offline source", async () => {
    const { view } = mount(() => ({ status: "bound" }));
    const millGroup = (
      await view.findByRole("heading", { name: "Mill" })
    ).closest("section") as HTMLElement;
    const cycle = within(millGroup)
      .getByText("Cycle start")
      .closest("li") as HTMLElement;
    expect(within(cycle).getByText("Operator panel")).toBeTruthy();
    expect(within(cycle).getByText("Start")).toBeTruthy();
    expect(within(cycle).getByText("Offline")).toBeTruthy();
    const hold = within(millGroup)
      .getByText("Feed hold")
      .closest("li") as HTMLElement;
    expect(within(hold).getByText("Ctrl+R")).toBeTruthy();
    expect(within(hold).queryByText("Offline")).toBeNull();
    // The shell's actions are a group of their own.
    expect(view.getByRole("heading", { name: "Eden" })).toBeTruthy();
  });

  it("binds a captured press and replaces a conflict only when the user agrees", async () => {
    const set = vi.fn((args: Record<string, unknown>) =>
      args.replace
        ? { status: "bound", trigger: args.trigger }
        : {
            status: "conflict",
            trigger: args.trigger,
            actionId: "app.mill/feed-hold",
          },
    );
    const { view, emit, commands } = mount(set);
    const row = (await view.findByText("Cycle start")).closest(
      "li",
    ) as HTMLElement;
    await fireEvent.click(within(row).getByText("Add shortcut"));
    await waitFor(() => expect(commands("shortcut/capture")).toHaveLength(1));

    const trigger = { source: "keyboard", key: "Ctrl+R" };
    emit("shortcut/captured", { captureId: "capture-1", trigger });
    await fireEvent.click(await view.findByRole("button", { name: "Replace" }));
    await waitFor(() => expect(set).toHaveBeenCalledTimes(2));
    const [first, second] = commands("shortcut/set");
    expect(first).toMatchObject({ trigger, actionId: "app.mill/cycle-start" });
    expect(first?.replace).toBeFalsy();
    expect(second).toEqual({
      trigger,
      actionId: "app.mill/cycle-start",
      replace: true,
    });
  });

  it("shows why an edit failed", async () => {
    const { view, emit, commands } = mount(() => {
      throw new Error("No installed app declares the action");
    });
    const row = (await view.findByText("Cycle start")).closest(
      "li",
    ) as HTMLElement;
    await fireEvent.click(within(row).getByText("Add shortcut"));
    await waitFor(() => expect(commands("shortcut/capture")).toHaveLength(1));
    emit("shortcut/captured", {
      captureId: "capture-1",
      trigger: { source: "keyboard", key: "F5" },
    });
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toContain("The shortcut was not changed");
    expect(alert.textContent).toContain("No installed app declares the action");
  });

  it("stops listening when Eden ends the capture and binds nothing", async () => {
    const set = vi.fn(() => ({ status: "bound" }));
    const { view, emit, commands } = mount(set);
    const row = (await view.findByText("Cycle start")).closest(
      "li",
    ) as HTMLElement;
    await fireEvent.click(within(row).getByText("Add shortcut"));
    await waitFor(() => expect(commands("shortcut/capture")).toHaveLength(1));
    // An event of an older capture does not end this one.
    emit("shortcut/captured", {
      captureId: "capture-0",
      cancelled: true,
      reason: "replaced",
    });
    expect(within(row).queryByText("Add shortcut")).toBeNull();

    emit("shortcut/captured", {
      captureId: "capture-1",
      cancelled: true,
      reason: "focus-lost",
    });
    expect(
      await view.findByText("Listening stopped because Settings lost focus."),
    ).toBeTruthy();
    expect(within(row).getByText("Add shortcut")).toBeTruthy();
    expect(set).not.toHaveBeenCalled();
  });
});
