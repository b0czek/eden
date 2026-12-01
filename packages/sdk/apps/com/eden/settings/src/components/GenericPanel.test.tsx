import type {
  SettingsPanelGenericSnapshot,
  SettingsPanelView,
} from "@edenapp/types";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import type { JSX } from "solid-js";
import { createSignal } from "solid-js";
import { assert, describe, expect, it, vi } from "vitest";
import { ActionConfirmationProvider } from "../actionConfirmation";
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

const renderWithDialogs = (ui: () => JSX.Element) =>
  render(ui, { wrapper: ActionConfirmationProvider });

/** What each action call sent: the instance path, action ID and invocation. */
const sent = (onAction: { mock: { calls: unknown[][] } }) =>
  onAction.mock.calls.map((call) => call.slice(0, 3));

describe("GenericPanel", () => {
  it.each(["toggle", "checkbox", "select", "radio", "text"] as const)(
    "shows the panel's %s value after an action, keeping refused text",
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
      const view = renderWithDialogs(() => (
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
        // Let the action settle before the next attempt.
        await new Promise((resolve) => setTimeout(resolve, 0));
        await waitFor(() => {
          if (kind === "toggle" || kind === "checkbox" || kind === "radio")
            expect((control as HTMLInputElement).checked).toBe(false);
          // Typed text the panel refused stays for the operator to correct.
          else
            expect(control.value).toBe(kind === "text" && !success ? "b" : "a");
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
    const view = renderWithDialogs(() => (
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
    const view = renderWithDialogs(() => (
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
    const view = renderWithDialogs(() => (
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
    const view = renderWithDialogs(() => (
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
    expect(sent(onAction)).toContainEqual([
      "section:main/node:devices/item:two/node:toggle",
      "set",
      { params: { deviceId: "two" }, value: true },
    ]);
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
    const view = renderWithDialogs(() => (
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
    await waitFor(() =>
      expect(sent(onAction)).toContainEqual([
        "section:main/node:name",
        "save",
        { params: { scope: "profile" }, value: "Eden" },
      ]),
    );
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
    const view = renderWithDialogs(() => (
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
      expect(sent(onAction)).toContainEqual([
        "section:main/node:credentials",
        "save",
        {
          params: { accountId: "one" },
          fields: { note: "draft", password: "secret" },
        },
      ]),
    );
    await waitFor(() =>
      expect(
        activeDialog.querySelector<HTMLInputElement>('input[type="password"]')
          ?.value,
      ).toBe(""),
    );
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
    const view = renderWithDialogs(() => (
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
    const view = renderWithDialogs(() => (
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

  it("asks for a button's confirmation in the app before running its action", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "button",
                  id: "reset",
                  label: "Reset network",
                  tone: "danger",
                  confirmation: "Forget every saved network?",
                  action: { actionId: "reset" },
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    const confirmDialog = async () => {
      await fireEvent.click(
        view.getByRole("button", { name: "Reset network" }),
      );
      const dialog = await screen.findByRole("dialog");
      expect(dialog.textContent).toContain("Forget every saved network?");
      return dialog;
    };

    const declined = await confirmDialog();
    await fireEvent.click(
      Array.from(declined.querySelectorAll("button")).find(
        (button) => button.textContent === "Cancel",
      ) as HTMLButtonElement,
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onAction).not.toHaveBeenCalled();

    const accepted = await confirmDialog();
    await fireEvent.click(
      Array.from(accepted.querySelectorAll("button")).find(
        (button) => button.textContent === "Reset network",
      ) as HTMLButtonElement,
    );
    await waitFor(() =>
      expect(sent(onAction)).toContainEqual([
        "section:main/node:reset",
        "reset",
        {},
      ]),
    );
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("renders each button and dialog text slot once", () => {
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "button",
                  id: "restart",
                  label: "Restart service",
                  description: "Stops active connections.",
                  action: { actionId: "restart" },
                },
                {
                  kind: "dialog",
                  id: "rename",
                  label: "Device name",
                  description: "Shown to other devices.",
                  buttonLabel: "Rename",
                  action: { actionId: "rename" },
                  dialog: {
                    title: "Rename device",
                    fields: [{ id: "name", label: "Name", input: "text" }],
                    submitLabel: "Save",
                    cancelLabel: "Cancel",
                  },
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={async () => ({ success: true })}
      />
    ));
    for (const text of [
      "Restart service",
      "Stops active connections.",
      "Device name",
      "Shown to other devices.",
      "Rename",
    ])
      expect(view.getAllByText(text)).toHaveLength(1);
  });

  it("blocks a dialog value that breaks its pattern with a localized message", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "dialog",
                  id: "host",
                  label: "Host name",
                  buttonLabel: "Edit",
                  action: { actionId: "save" },
                  dialog: {
                    title: "Host name",
                    fields: [
                      {
                        id: "name",
                        label: "Name",
                        input: "text",
                        // Like HTML's pattern attribute, it must match the whole value:
                        // "Not Valid" contains matching letters but is blocked.
                        validation: { pattern: "[a-z-]+" },
                      },
                    ],
                    submitLabel: "Save",
                    cancelLabel: "Cancel",
                  },
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    await fireEvent.click(view.getByText("Edit"));
    const form = document.querySelector<HTMLFormElement>('form[role="dialog"]');
    const input = form?.querySelector<HTMLInputElement>('input[name="name"]');
    if (!form || !input) throw new Error("missing dialog");
    await fireEvent.input(input, { target: { value: "Not Valid" } });
    await fireEvent.submit(form);
    expect(form.textContent).toContain("Enter a value in the expected format.");
    expect(onAction).not.toHaveBeenCalled();

    await fireEvent.input(input, { target: { value: "valid-name" } });
    await fireEvent.submit(form);
    await waitFor(() =>
      expect(sent(onAction)).toContainEqual([
        "section:main/node:host",
        "save",
        { fields: { name: "valid-name" } },
      ]),
    );
    view.unmount();
  });

  it("keeps an input value above its maximum as a draft with a localized message", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "input",
                  input: "number",
                  id: "volume",
                  label: "Volume",
                  value: 5,
                  validation: { min: 0, max: 10 },
                  action: { actionId: "set-volume" },
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    const input = view.getByLabelText("Volume") as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "42" } });
    await fireEvent.blur(input);
    expect(view.getByText("Enter 10 or less.")).toBeTruthy();
    expect(input.value).toBe("42");
    expect(onAction).not.toHaveBeenCalled();

    await fireEvent.input(input, { target: { value: "7" } });
    await fireEvent.blur(input);
    await waitFor(() =>
      expect(sent(onAction)).toContainEqual([
        "section:main/node:volume",
        "set-volume",
        { value: 7 },
      ]),
    );
    await waitFor(() =>
      expect(view.queryByText("Enter 10 or less.")).toBeNull(),
    );
  });
  it("shows a toggle's failure text with the toggle", async () => {
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "toggle",
                  id: "radio",
                  label: "Wi-Fi",
                  value: false,
                  action: { actionId: "set-radio" },
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={async () => ({
          success: false,
          error: {
            code: "action_failed",
            message: "The settings operation failed.",
            failure: {
              outcome: "rejected",
              title: "Wi-Fi not changed",
              fields: { value: "Connect the antenna first." },
            },
          },
        })}
      />
    ));
    const toggle = view.container.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    assert(toggle, "Missing toggle");
    await fireEvent.click(toggle);

    const issue = await view.findByText("Connect the antenna first.");
    expect(toggle.getAttribute("aria-describedby")).toContain(issue.id);
    expect(toggle.checked).toBe(false);
    view.unmount();
  });

  it("states why a control is disabled, also when its list item is", () => {
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "button",
                  id: "pair",
                  label: "Pair",
                  disabled: true,
                  disabledReason: "No controller is connected.",
                  action: { actionId: "pair" },
                },
                {
                  kind: "collection",
                  id: "ports",
                  label: "Ports",
                  items: [
                    {
                      id: "eth0",
                      title: "eth0",
                      disabled: true,
                      disabledReason: "Restart offline to change ports.",
                      nodes: [
                        {
                          kind: "button",
                          id: "use",
                          label: "Use",
                          action: { actionId: "use" },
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
    const reasonOf = (label: string) => {
      const control = view.getByRole("button", { name: label });
      expect((control as HTMLButtonElement).disabled).toBe(true);
      return (control.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent)
        .join(" ");
    };
    expect(reasonOf("Pair")).toContain("No controller is connected.");
    expect(reasonOf("Use")).toContain("Restart offline to change ports.");
    view.unmount();
  });

  it("shows progress and lets the operator expand a long code value", async () => {
    const fingerprint = "e5ef68593490a5e3".repeat(8);
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "status",
                  id: "copy",
                  label: "Copying",
                  progress: { completed: 3, total: 4 },
                },
                {
                  kind: "status",
                  id: "fingerprint",
                  label: "Fingerprint",
                  value: fingerprint,
                  format: "code",
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={vi.fn<PanelAction>()}
      />
    ));
    const progress = view.getByRole("progressbar", { name: "Copying" });
    expect(progress.getAttribute("aria-valuenow")).toBe("3");
    expect(progress.getAttribute("aria-valuemax")).toBe("4");

    const expand = view.getByRole("button", { expanded: false });
    expect(view.getByText(fingerprint).textContent).toBe(fingerprint);
    await fireEvent.click(expand);
    expect(expand.getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });

  it("runs the action the operator confirmed even if the view changes meanwhile", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const service = (running: boolean) =>
      panel({
        sections: [
          {
            id: "main",
            nodes: [
              {
                kind: "button",
                id: "service",
                label: "Service",
                confirmation: running ? "Stop the service?" : undefined,
                action: { actionId: running ? "stop" : "start" },
              },
            ],
          },
        ],
      });
    const [loaded, setLoaded] = createSignal(service(true));
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={loaded()}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    await fireEvent.click(view.getByRole("button", { name: "Service" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Stop the service?");

    setLoaded(service(false));
    await fireEvent.click(
      Array.from(dialog.querySelectorAll("button")).find(
        (button) => button.textContent === "Service",
      ) as HTMLButtonElement,
    );
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    expect(sent(onAction)).toEqual([["section:main/node:service", "stop", {}]]);
    view.unmount();
  });

  it("does not send an emptied required number input as a number", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "input",
                  id: "port",
                  label: "Port",
                  input: "number",
                  value: 80,
                  validation: { required: true, min: 1 },
                  action: { actionId: "set-port" },
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    const input = view.getByLabelText("Port") as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "" } });
    await fireEvent.blur(input);

    expect(await view.findByText("This field is required.")).toBeTruthy();
    expect(onAction).not.toHaveBeenCalled();
    view.unmount();
  });
  it("confirms an input's change once, and a declined change shows the panel's value", async () => {
    const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
    const view = renderWithDialogs(() => (
      <GenericPanel
        panel={panel({
          sections: [
            {
              id: "main",
              nodes: [
                {
                  kind: "input",
                  id: "name",
                  label: "Name",
                  input: "text",
                  value: "Lathe",
                  confirm: {
                    title: "Rename the machine?",
                    confirmLabel: "Rename",
                  },
                  action: { actionId: "rename" },
                },
              ],
            },
          ],
        })}
        busyActions={() => new Set()}
        onAction={onAction}
      />
    ));
    const input =
      view.container.querySelector<HTMLInputElement>('input[name="name"]');
    assert(input, "Missing input");
    const choose = async (label: string) => {
      const dialog = await screen.findByRole("dialog");
      await fireEvent.click(
        Array.from(dialog.querySelectorAll("button")).find(
          (button) => button.textContent === label,
        ) as HTMLButtonElement,
      );
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    };

    await fireEvent.input(input, { target: { value: "Mill" } });
    await fireEvent.blur(input);
    await choose("Cancel");
    expect(onAction).not.toHaveBeenCalled();
    await waitFor(() => expect(input.value).toBe("Lathe"));

    await fireEvent.input(input, { target: { value: "Mill" } });
    await fireEvent.blur(input);
    // The dialog takes focus, which blurs the input again.
    await fireEvent.blur(input);
    await choose("Rename");
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent(onAction)).toEqual([
      ["section:main/node:name", "rename", { value: "Mill" }],
    ]);
    view.unmount();
  });
});
