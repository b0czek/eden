import type {
  SettingsPanelDialogNode,
  SettingsPanelGenericSnapshot,
  SettingsPanelNode,
  SettingsPanelView,
} from "@edenapp/types";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { assert, describe, expect, it, vi } from "vitest";
import type { PanelAction } from "../types";
import GenericPanel from "./GenericPanel";

const panel = (view: SettingsPanelView): SettingsPanelGenericSnapshot => ({
  id: "test.panel",
  title: "Test",
  source: "host",
  renderer: "generic",
  actions: [],
  view,
});

/** The text of the elements that describe a control. */
const description = (control: HTMLElement) =>
  (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "");

const dialogNode = (
  extra: Partial<SettingsPanelDialogNode> = {},
): SettingsPanelDialogNode => ({
  kind: "dialog",
  id: "rename",
  label: "Name",
  buttonLabel: "Rename",
  action: { actionId: "rename" },
  dialog: {
    title: "Rename",
    fields: [{ id: "name", label: "New name", input: "text" }],
    submitLabel: "Save",
    cancelLabel: "Cancel",
  },
  ...extra,
});

describe("GenericPanel", () => {
  it.each(["toggle", "checkbox", "select", "radio", "text"] as const)(
    "restores an unchanged %s after action completion",
    async (kind) => {
      const snapshot = () =>
        panel({
          sections: [
            {
              id: "main",
              nodes: [
                kind === "toggle"
                  ? {
                      kind: "toggle",
                      id: "value",
                      label: "Value",
                      value: false,
                      action: { actionId: "save" },
                    }
                  : {
                      kind: "input",
                      id: "value",
                      label: "Value",
                      ...(kind === "checkbox"
                        ? { input: kind, value: false }
                        : kind === "text"
                          ? { input: kind, value: "a" }
                          : {
                              input: kind,
                              value: "a",
                              options: [
                                { value: "a", label: "A" },
                                { value: "b", label: "B" },
                              ],
                            }),
                      action: { actionId: "save" },
                    },
              ],
            },
          ],
        });
      const [loaded, setLoaded] = createSignal(snapshot());
      let finish!: (success: boolean) => void;
      const view = render(() => (
        <GenericPanel
          panel={loaded()}
          busyActions={() => new Set()}
          onAction={async () => {
            const success = await new Promise<boolean>((resolve) => {
              finish = resolve;
            });
            setLoaded(snapshot());
            return { success };
          }}
        />
      ));
      const control = view.container.querySelector<
        HTMLInputElement | HTMLSelectElement
      >(
        kind === "select"
          ? "select"
          : kind === "radio"
            ? 'input[value="b"]'
            : "input",
      );
      assert(control, "Missing panel control");
      for (const success of [false, true]) {
        if (kind === "toggle" || kind === "checkbox" || kind === "radio")
          await fireEvent.click(control);
        else if (kind === "select")
          await fireEvent.change(control, { target: { value: "b" } });
        else {
          await fireEvent.input(control, { target: { value: "b" } });
          await fireEvent.blur(control);
        }
        finish(success);
        await waitFor(() => {
          if (kind === "toggle" || kind === "checkbox" || kind === "radio")
            expect((control as HTMLInputElement).checked).toBe(false);
          else expect(control.value).toBe("a");
        });
        if (kind === "radio")
          expect(
            view.container.querySelector<HTMLInputElement>('input[value="a"]')
              ?.checked,
          ).toBe(true);
      }
    },
  );

  it("keeps same-ID radio groups in different sections independent", async () => {
    const view = render(() => (
      <GenericPanel
        panel={panel({
          sections: ["one", "two"].map((id) => ({
            id,
            nodes: [
              {
                kind: "input",
                input: "radio",
                id: "choice",
                label: "Choice",
                value: "a",
                options: [
                  { value: "a", label: "A" },
                  { value: "b", label: "B" },
                ],
                action: { actionId: "save" },
              },
            ],
          })),
        })}
        busyActions={() => new Set()}
        onAction={() => new Promise(() => {})}
      />
    ));
    const radios = view.container.querySelectorAll<HTMLInputElement>(
      'input[type="radio"]',
    );
    const secondRadio = radios[1];
    assert(secondRadio, "Missing second radio option");
    fireEvent.click(secondRadio);
    expect(radios[0]?.checked).toBe(false);
    expect(secondRadio.checked).toBe(true);
    expect(radios[2]?.checked).toBe(true);
  });

  it("discards dirty drafts when the input kind changes", async () => {
    const snapshot = (input: "text" | "number", value: string | number) =>
      panel({
        sections: [
          {
            id: "main",
            nodes: [
              {
                kind: "input",
                ...(input === "text"
                  ? { input, value: String(value) }
                  : { input, value: Number(value) }),
                id: "value",
                label: "Value",
                action: { actionId: "save" },
              },
            ],
          },
        ],
      });
    const [loaded, setLoaded] = createSignal(snapshot("text", "initial"));
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const view = render(() => (
      <GenericPanel
        panel={loaded()}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    const original = view.container.querySelector("input");
    assert(original, "Missing original input");
    fireEvent.input(original, { target: { value: "draft" } });
    setLoaded(snapshot("text", "refreshed"));
    expect(original.value).toBe("draft");
    setLoaded(snapshot("number", 42));
    const numeric = view.container.querySelector("input");
    assert(numeric, "Missing numeric input");
    expect(numeric.type).toBe("number");
    expect(numeric.value).toBe("42");
    await fireEvent.blur(numeric);
    expect(onAction).not.toHaveBeenCalled();
  });

  it("reconciles sections, nodes, collection items, and row nodes by stable ID", async () => {
    const [loaded, setLoaded] = createSignal(
      panel({
        sections: [
          {
            id: "main",
            nodes: [
              {
                kind: "collection",
                id: "devices",
                label: "Devices",
                items: [
                  {
                    id: "one",
                    title: "One",
                    nodes: [
                      {
                        kind: "status",
                        id: "health",
                        label: "Health",
                        value: "Good",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    const view = render(() => (
      <GenericPanel
        panel={loaded()}
        busyActions={() => new Set()}
        onAction={async () => ({ success: true })}
      />
    ));
    const section = view.container.querySelector(".settings-section");
    const collection = view.container.querySelector(".settings-collection");
    const item = view.container.querySelector(".settings-collection-item");
    const row = view.container.querySelector(".settings-row-node");
    setLoaded(
      panel({
        sections: [
          { id: "other", nodes: [] },
          {
            id: "main",
            nodes: [
              { kind: "status", id: "extra", label: "Extra" },
              {
                kind: "collection",
                id: "devices",
                label: "Devices",
                items: [
                  { id: "two", title: "Two", nodes: [] },
                  {
                    id: "one",
                    title: "Renamed",
                    nodes: [
                      { kind: "status", id: "extra", label: "Extra" },
                      {
                        kind: "status",
                        id: "health",
                        label: "Health",
                        value: "Great",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    await waitFor(() =>
      expect(view.container.textContent).toContain("Renamed"),
    );
    expect(view.container.querySelectorAll(".settings-section")[1]).toBe(
      section,
    );
    expect(view.container.querySelector(".settings-collection")).toBe(
      collection,
    );
    expect(
      view.container.querySelectorAll(".settings-collection-item")[1],
    ).toBe(item);
    expect(item?.querySelectorAll(".settings-row-node")[1]).toBe(row);
  });

  it("uses instance paths for busy state and sends isolated action envelopes", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const firstPath = "section:main/node:devices/item:one/node:toggle";
    const loaded = panel({
      sections: [
        {
          id: "main",
          nodes: [
            {
              kind: "collection",
              id: "devices",
              label: "Devices",
              items: ["one", "two"].map((id) => ({
                id,
                title: id,
                nodes: [
                  {
                    kind: "toggle",
                    id: "toggle",
                    label: "Enabled",
                    value: false,
                    action: { actionId: "set", params: { deviceId: id } },
                  },
                ],
              })),
            },
          ],
        },
      ],
    });
    const view = render(() => (
      <GenericPanel
        panel={loaded}
        busyActions={() => new Set([firstPath])}
        onAction={onAction}
      />
    ));
    const toggles = view.container.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(toggles[0]?.disabled).toBe(true);
    expect(toggles[1]?.disabled).toBe(false);
    if (!toggles[1]) throw new Error("missing toggle");
    await fireEvent.change(toggles[1], { target: { checked: true } });
    expect(onAction).toHaveBeenCalledWith(
      "section:main/node:devices/item:two/node:toggle",
      "set",
      { params: { deviceId: "two" }, value: true },
    );
  });

  it("commits inputs with value envelopes and respects resolved disabled state", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const loaded = panel({
      sections: [
        {
          id: "main",
          nodes: [
            {
              kind: "input",
              input: "text",
              id: "name",
              label: "Name",
              value: "E",
              action: { actionId: "save", params: { scope: "profile" } },
            },
            {
              kind: "button",
              id: "protected",
              label: "Protected",
              disabled: true,
              action: { actionId: "protected" },
            },
          ],
        },
      ],
    });
    const view = render(() => (
      <GenericPanel
        panel={loaded}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    const input =
      view.container.querySelector<HTMLInputElement>('input[type="text"]');
    if (!input) throw new Error("missing input");
    await fireEvent.input(input, { target: { value: "Eden" } });
    await fireEvent.blur(input);
    expect(onAction).toHaveBeenCalledWith("section:main/node:name", "save", {
      params: { scope: "profile" },
      value: "Eden",
    });
    expect(
      (
        view
          .getAllByText("Protected")
          .find(
            (element) => element instanceof HTMLButtonElement,
          ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("preserves compatible dialog drafts across views and always clears passwords", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({
      success: false,
      error: {
        code: "validation",
        message: "Invalid",
        fields: { "fields.password": "Rejected" },
      },
    }));
    const dialog = (label: string, includeNote = true): SettingsPanelView => ({
      sections: [
        {
          id: "main",
          nodes: [
            {
              kind: "dialog",
              id: "credentials",
              label: "Credentials",
              buttonLabel: "Edit",
              action: { actionId: "save", params: { accountId: "one" } },
              dialog: {
                title: label,
                fields: [
                  ...(includeNote
                    ? [
                        {
                          id: "note",
                          label: "Note",
                          input: "text" as const,
                          value: "initial",
                        },
                      ]
                    : []),
                  {
                    id: "password",
                    label: "Password",
                    input: "password" as const,
                    validation: { required: true },
                  },
                ],
                submitLabel: "Save",
                cancelLabel: "Cancel",
              },
            },
          ],
        },
      ],
    });
    const [loaded, setLoaded] = createSignal(panel(dialog("Credentials")));
    const view = render(() => (
      <GenericPanel
        panel={loaded()}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    await fireEvent.click(view.getByText("Edit"));
    const activeDialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const note =
      activeDialog?.querySelector<HTMLInputElement>('input[type="text"]');
    const password = activeDialog?.querySelector<HTMLInputElement>(
      'input[type="password"]',
    );
    if (!activeDialog || !note || !password) throw new Error("missing fields");
    await fireEvent.input(note, { target: { value: "draft" } });
    await fireEvent.input(password, { target: { value: "secret" } });
    setLoaded(panel(dialog("Updated")));
    await waitFor(() => expect(document.body.textContent).toContain("Updated"));
    expect(
      activeDialog.querySelector<HTMLInputElement>('input[type="text"]')?.value,
    ).toBe("draft");
    const form = document.querySelector<HTMLFormElement>('form[role="dialog"]');
    if (!form) throw new Error("missing form");
    await fireEvent.submit(form);
    await waitFor(() =>
      expect(onAction).toHaveBeenCalledWith(
        "section:main/node:credentials",
        "save",
        {
          params: { accountId: "one" },
          fields: { note: "draft", password: "secret" },
        },
      ),
    );
    expect(
      activeDialog.querySelector<HTMLInputElement>('input[type="password"]')
        ?.value,
    ).toBe("");
    setLoaded(panel(dialog("Updated again", false)));
    await waitFor(() =>
      expect(
        activeDialog.querySelector<HTMLInputElement>('input[type="text"]'),
      ).toBeNull(),
    );
    view.unmount();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("discards dialog drafts and errors when a field disappears", async () => {
    const dialog = (
      includeField: boolean,
      value: string,
    ): SettingsPanelView => ({
      sections: [
        {
          id: "main",
          nodes: [
            {
              kind: "dialog",
              id: "profile",
              label: "Profile",
              buttonLabel: "Edit",
              action: { actionId: "save" },
              dialog: {
                title: "Profile",
                fields: includeField
                  ? [{ id: "name", label: "Name", input: "text", value }]
                  : [],
                submitLabel: "Save",
                cancelLabel: "Cancel",
              },
            },
          ],
        },
      ],
    });
    const [loaded, setLoaded] = createSignal(panel(dialog(true, "initial")));
    const view = render(() => (
      <GenericPanel
        panel={loaded()}
        busyActions={() => new Set()}
        onAction={async () => ({
          success: false,
          error: {
            code: "validation",
            message: "Invalid",
            fields: { "fields.name": "Rejected" },
          },
        })}
      />
    ));
    await fireEvent.click(view.getByText("Edit"));
    const form = document.querySelector<HTMLFormElement>('form[role="dialog"]');
    const input = form?.querySelector<HTMLInputElement>('input[name="name"]');
    if (!form || !input) throw new Error("missing dialog");
    await fireEvent.input(input, { target: { value: "draft" } });
    await fireEvent.submit(form);
    await waitFor(() =>
      expect(document.body.textContent).toContain("Rejected"),
    );

    setLoaded(panel(dialog(false, "unused")));
    await waitFor(() =>
      expect(form.querySelector('input[name="name"]')).toBeNull(),
    );
    setLoaded(panel(dialog(true, "restored")));
    await waitFor(() =>
      expect(
        form.querySelector<HTMLInputElement>('input[name="name"]')?.value,
      ).toBe("restored"),
    );
    expect(document.body.textContent).not.toContain("Rejected");
    view.unmount();
  });

  it("discards dialog drafts when a field changes input kind", async () => {
    const dialog = (
      input: "text" | "password",
      value?: string,
    ): SettingsPanelView => ({
      sections: [
        {
          id: "main",
          nodes: [
            {
              kind: "dialog",
              id: "credentials",
              label: "Credentials",
              buttonLabel: "Edit",
              action: { actionId: "save" },
              dialog: {
                title: "Credentials",
                fields: [
                  input === "password"
                    ? { id: "credential", label: "Credential", input }
                    : { id: "credential", label: "Credential", input, value },
                ],
                submitLabel: "Save",
                cancelLabel: "Cancel",
              },
            },
          ],
        },
      ],
    });
    const [loaded, setLoaded] = createSignal(panel(dialog("password")));
    const view = render(() => (
      <GenericPanel
        panel={loaded()}
        busyActions={() => new Set()}
        onAction={async () => ({ success: true })}
      />
    ));
    await fireEvent.click(view.getByText("Edit"));
    const form = document.querySelector<HTMLFormElement>('form[role="dialog"]');
    const password = form?.querySelector<HTMLInputElement>(
      'input[name="credential"]',
    );
    if (!form || !password) throw new Error("missing dialog");
    await fireEvent.input(password, { target: { value: "secret" } });

    setLoaded(panel(dialog("text", "visible default")));
    await waitFor(() => {
      const text = form.querySelector<HTMLInputElement>(
        'input[name="credential"]',
      );
      expect(text?.type).toBe("text");
      expect(text?.value).toBe("visible default");
    });
    const text = form.querySelector<HTMLInputElement>(
      'input[name="credential"]',
    );
    if (!text) throw new Error("missing text field");
    await fireEvent.input(text, { target: { value: "text draft" } });

    setLoaded(panel(dialog("password")));
    await waitFor(() => {
      const nextPassword = form.querySelector<HTMLInputElement>(
        'input[name="credential"]',
      );
      expect(nextPassword?.type).toBe("password");
      expect(nextPassword?.value).toBe("");
    });
    view.unmount();
  });
  const reasonCases = [
    ["button", "button", "Restart"],
    ["toggle", "checkbox", "Enabled"],
    ["text", "textbox", "Host"],
    ["textarea", "textbox", "Notes"],
    ["select", "combobox", "Mode"],
    ["radio", "radiogroup", "Band"],
    ["checkbox", "checkbox", "Metered"],
    ["dialog", "button", "Rename"],
  ] as const;
  const reasonNode = (
    kind: (typeof reasonCases)[number][0],
    label: string,
    disabled: boolean,
  ): SettingsPanelNode => {
    const state = {
      disabled,
      disabledReason: "No controller is connected.",
      action: { actionId: "change" },
    };
    const options = [
      { value: "a", label: "A" },
      { value: "b", label: "B" },
    ];
    switch (kind) {
      case "button":
        return { kind, id: "node", label, ...state };
      case "toggle":
        return { kind, id: "node", label, value: false, ...state };
      case "dialog":
        return dialogNode(state);
      case "checkbox":
        return {
          kind: "input",
          input: kind,
          id: "node",
          label,
          value: false,
          ...state,
        };
      case "select":
      case "radio":
        return {
          kind: "input",
          input: kind,
          id: "node",
          label,
          value: "a",
          options,
          ...state,
        };
      default:
        return {
          kind: "input",
          input: kind,
          id: "node",
          label,
          value: "",
          ...state,
        };
    }
  };

  it.each(reasonCases)(
    "states why a disabled %s is disabled, once and outside its name",
    (kind, role, name) => {
      const [disabled, setDisabled] = createSignal(true);
      const view = render(() => (
        <GenericPanel
          panel={panel({
            sections: [
              { id: "main", nodes: [reasonNode(kind, name, disabled())] },
            ],
          })}
          busyActions={() => new Set()}
          onAction={vi.fn<PanelAction>()}
        />
      ));
      // An exact name match shows that the reason is not part of the label.
      // The radio group has no accessible name to match.
      const query = kind === "radio" ? {} : { name };
      const control = view.getByRole(role, query);
      expect(view.getAllByText("No controller is connected.")).toHaveLength(1);
      expect(description(control)).toEqual(["No controller is connected."]);

      setDisabled(false);
      expect(view.queryByText("No controller is connected.")).toBeNull();
      expect(description(view.getByRole(role, query))).toEqual([]);
      view.unmount();
    },
  );

  it("states on a disabled list item why each of its controls is disabled", () => {
    const itemReason = "Restart offline to change ports.";
    const view = render(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "collection",
                  id: "ports",
                  label: "Ports",
                  items: [
                    {
                      id: "eth0",
                      title: "eth0",
                      disabled: true,
                      disabledReason: itemReason,
                      nodes: [
                        {
                          kind: "button",
                          id: "use",
                          label: "Use",
                          action: { actionId: "use" },
                        },
                        {
                          kind: "toggle",
                          id: "dhcp",
                          label: "DHCP",
                          value: false,
                          disabled: true,
                          disabledReason: "Managed by the controller.",
                          action: { actionId: "dhcp" },
                        },
                        dialogNode(),
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={vi.fn<PanelAction>()}
      />
    ));
    expect(view.getAllByText(itemReason)).toHaveLength(1);
    for (const control of [
      view.getByRole("button", { name: "Use" }),
      view.getByRole("button", { name: "Rename" }),
    ])
      expect(description(control)).toEqual([itemReason]);
    expect(description(view.getByRole("checkbox", { name: "DHCP" }))).toEqual([
      "Managed by the controller.",
      itemReason,
    ]);
    view.unmount();
  });

  it("states each distinct reason of a list item's controls once on the item", () => {
    const offline = "Restart offline to change ports.";
    const managed = "Managed by the controller.";
    const view = render(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "collection",
                  id: "ports",
                  label: "Ports",
                  items: [
                    {
                      id: "eth0",
                      title: "eth0",
                      nodes: [
                        {
                          kind: "button",
                          id: "use",
                          label: "Use",
                          disabled: true,
                          disabledReason: offline,
                          action: { actionId: "use" },
                        },
                        dialogNode({ disabled: true, disabledReason: offline }),
                        {
                          kind: "toggle",
                          id: "dhcp",
                          label: "DHCP",
                          value: false,
                          disabled: true,
                          disabledReason: managed,
                          action: { actionId: "dhcp" },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={vi.fn<PanelAction>()}
      />
    ));
    expect(view.getAllByText(offline)).toHaveLength(1);
    expect(view.getAllByText(managed)).toHaveLength(1);
    for (const control of [
      view.getByRole("button", { name: "Use" }),
      view.getByRole("button", { name: "Rename" }),
    ])
      expect(description(control)).toEqual([offline]);
    expect(description(view.getByRole("checkbox", { name: "DHCP" }))).toEqual([
      managed,
    ]);
    view.unmount();
  });

  it("states by an open dialog's submit button why its node became disabled", async () => {
    const [disabled, setDisabled] = createSignal(false);
    const view = render(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                dialogNode({
                  disabled: disabled(),
                  disabledReason: "No controller is connected.",
                }),
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={vi.fn<PanelAction>()}
      />
    ));
    await fireEvent.click(view.getByRole("button", { name: "Rename" }));
    // The dialog opens in a portal outside the panel.
    const dialog = screen.getByRole("dialog");
    const submit = screen.getByRole("button", { name: "Save" });
    expect(description(submit)).toEqual([]);

    setDisabled(true);
    expect(submit).toHaveProperty("disabled", true);
    expect(description(submit)).toEqual(["No controller is connected."]);
    expect(
      dialog.contains(
        document.getElementById(submit.getAttribute("aria-describedby") ?? ""),
      ),
    ).toBe(true);
    view.unmount();
  });
});
