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

function mount(
  set: (args: Record<string, unknown>) => unknown,
  lists = { actions, bindings },
) {
  const listeners = new Map<string, (data: unknown) => void>();
  const shellCommand = vi.fn(
    async (command: string, args: Record<string, unknown>) => {
      switch (command) {
        case "action/list":
          return lists.actions;
        case "shortcut/list":
          return lists.bindings;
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

/** Opens the editor of the action that the list shows as `label`. */
async function openEditor(
  view: ReturnType<typeof mount>["view"],
  label: string,
) {
  await fireEvent.click(
    await view.findByRole("button", { name: new RegExp(`^${label}`) }),
  );
  return view.findByRole("heading", { name: label });
}

describe("ShortcutsTab", () => {
  it("groups actions by owner and marks bindings to an offline source", async () => {
    const { view } = mount(() => ({ status: "bound" }));
    const millGroup = (
      await view.findByRole("heading", { name: "Mill" })
    ).closest("section") as HTMLElement;
    const cycle = within(millGroup).getByRole("button", {
      name: /Cycle start/,
    });
    expect(within(cycle).getByText("Start")).toBeTruthy();
    expect(within(cycle).getByText("Offline")).toBeTruthy();
    const hold = within(millGroup).getByRole("button", { name: /Feed hold/ });
    expect(within(hold).getByText("Ctrl+R")).toBeTruthy();
    expect(within(hold).queryByText("Offline")).toBeNull();
    // The shell's actions are a group of their own, named for what they do.
    const shell = view
      .getByRole("heading", { name: "Open apps" })
      .closest("section") as HTMLElement;
    expect(
      within(shell).getByRole("button", { name: /Open Mill/ }),
    ).toBeTruthy();

    // The editor names the source of each key.
    await openEditor(view, "Cycle start");
    expect(view.getByText("Operator panel")).toBeTruthy();
  });

  it("filters actions by their name or a bound key", async () => {
    const { view } = mount(() => ({ status: "bound" }));
    const filter = await view.findByRole("searchbox", {
      name: "Filter shortcuts",
    });
    await fireEvent.input(filter, { target: { value: "ctrl+r" } });
    expect(view.getByRole("button", { name: /Feed hold/ })).toBeTruthy();
    expect(view.queryByRole("button", { name: /Cycle start/ })).toBeNull();
    await fireEvent.input(filter, { target: { value: "nothing like this" } });
    expect(view.getByText("No shortcut matches the filter.")).toBeTruthy();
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
    await openEditor(view, "Cycle start");
    await fireEvent.click(view.getByRole("button", { name: "Add shortcut" }));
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
    await openEditor(view, "Cycle start");
    await fireEvent.click(view.getByRole("button", { name: "Add shortcut" }));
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
    await openEditor(view, "Cycle start");
    await fireEvent.click(view.getByRole("button", { name: "Add shortcut" }));
    await waitFor(() => expect(commands("shortcut/capture")).toHaveLength(1));
    // An event of an older capture does not end this one.
    emit("shortcut/captured", {
      captureId: "capture-0",
      cancelled: true,
      reason: "replaced",
    });
    expect(view.queryByRole("button", { name: "Add shortcut" })).toBeNull();

    emit("shortcut/captured", {
      captureId: "capture-1",
      cancelled: true,
      reason: "focus-lost",
    });
    expect(
      await view.findByText("Listening stopped because Settings lost focus."),
    ).toBeTruthy();
    expect(view.getByRole("button", { name: "Add shortcut" })).toBeTruthy();
    expect(set).not.toHaveBeenCalled();
  });

  it("stops listening when the editor closes during a capture", async () => {
    const set = vi.fn(() => ({ status: "bound" }));
    const { view, emit, commands } = mount(set);
    await openEditor(view, "Cycle start");
    await fireEvent.click(view.getByRole("button", { name: "Add shortcut" }));
    await waitFor(() => expect(commands("shortcut/capture")).toHaveLength(1));

    await fireEvent.click(view.getByRole("button", { name: "Back" }));
    expect(commands("shortcut/cancel-capture")).toHaveLength(1);
    emit("shortcut/captured", {
      captureId: "capture-1",
      trigger: { source: "keyboard", key: "F5" },
    });
    await Promise.resolve();
    expect(set).not.toHaveBeenCalled();
  });

  it("closes the editor and stops listening when its action goes away", async () => {
    const set = vi.fn(() => ({ status: "bound" }));
    const lists = { actions, bindings };
    const { view, emit, commands } = mount(set, lists);
    await openEditor(view, "Cycle start");
    await fireEvent.click(view.getByRole("button", { name: "Add shortcut" }));
    await waitFor(() => expect(commands("shortcut/capture")).toHaveLength(1));

    // The app that declares the action is uninstalled.
    lists.actions = actions.filter((a) => a.id !== "app.mill/cycle-start");
    lists.bindings = bindings.filter(
      (b) => b.actionId !== "app.mill/cycle-start",
    );
    emit("shortcut/changed", undefined);
    expect(
      await view.findByRole("button", { name: /^Feed hold/ }),
    ).toBeTruthy();
    expect(commands("shortcut/cancel-capture")).toHaveLength(1);
    emit("shortcut/captured", {
      captureId: "capture-1",
      trigger: { source: "keyboard", key: "F5" },
    });
    await Promise.resolve();
    expect(set).not.toHaveBeenCalled();

    // The action returning later does not reopen its editor by itself.
    lists.actions = actions;
    lists.bindings = bindings;
    emit("shortcut/changed", undefined);
    expect(
      await view.findByRole("button", { name: /^Cycle start/ }),
    ).toBeTruthy();
    expect(view.queryByRole("heading", { name: "Cycle start" })).toBeNull();
  });
});
