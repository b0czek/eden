import type { SettingsPanelView } from "@edenapp/types";
import { panelDefinition } from "../../../../../tests/support/settings/panels";
import { cloneAndValidatePanelView } from "./view";

const definition = () =>
  panelDefinition({
    actions: [
      {
        id: "button",
        params: {
          type: "object",
          required: true,
          properties: { deviceId: { type: "string", required: true } },
          additionalProperties: false,
        },
      },
      { id: "toggle", value: { type: "boolean", required: true } },
      {
        id: "dialog",
        fields: {
          type: "object",
          required: true,
          properties: { password: { type: "string", required: true } },
          additionalProperties: false,
        },
      },
    ],
  });

const view = (): SettingsPanelView => ({
  sections: [
    {
      id: "main",
      nodes: [
        {
          kind: "status",
          id: "status",
          label: "Status",
          value: "Ready",
          badge: { label: "Online", tone: "success" },
          progress: { completed: 1, total: 4 },
        },
        {
          kind: "toggle",
          id: "toggle",
          label: "Enabled",
          value: true,
          action: { actionId: "toggle" },
        },
        {
          kind: "button",
          id: "button",
          label: "Reset",
          action: { actionId: "button", params: { deviceId: "one" } },
        },
        {
          kind: "input",
          input: "select",
          id: "mode",
          label: "Mode",
          value: "a",
          options: [{ value: "a", label: "A" }],
          action: { actionId: "button", params: { deviceId: "one" } },
        },
        {
          kind: "dialog",
          id: "dialog",
          label: "Password",
          buttonLabel: "Change",
          action: { actionId: "dialog" },
          dialog: {
            title: "Change",
            fields: [{ id: "password", label: "Password", input: "password" }],
            submitLabel: "Save",
            cancelLabel: "Cancel",
          },
        },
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
                  progress: "indeterminate",
                },
                {
                  kind: "button",
                  id: "remove",
                  label: "Remove",
                  action: { actionId: "button", params: { deviceId: "one" } },
                },
                {
                  kind: "toggle",
                  id: "live",
                  label: "Live",
                  value: true,
                  action: { actionId: "toggle" },
                },
                {
                  kind: "dialog",
                  id: "secret",
                  label: "Secret",
                  buttonLabel: "Set",
                  action: { actionId: "dialog" },
                  dialog: {
                    title: "Set",
                    fields: [
                      { id: "password", label: "Password", input: "password" },
                    ],
                    submitLabel: "Save",
                    cancelLabel: "Cancel",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});

describe("settings panel views", () => {
  it("accepts every resolved node kind and collection row primitive", () => {
    expect(cloneAndValidatePanelView(definition(), view())).toEqual(view());
  });

  it.each([
    [
      "duplicate sections",
      () => {
        const value = view();
        value.sections.push(value.sections[0] as never);
        return value;
      },
    ],
    [
      "duplicate nodes",
      () => {
        const value = view();
        value.sections[0]?.nodes.push(value.sections[0].nodes[0] as never);
        return value;
      },
    ],
    [
      "duplicate items",
      () => {
        const value = view();
        const node = value.sections[0]?.nodes[5];
        if (node?.kind === "collection")
          node.items.push(node.items[0] as never);
        return value;
      },
    ],
    [
      "duplicate row nodes",
      () => {
        const value = view();
        const node = value.sections[0]?.nodes[5];
        if (node?.kind === "collection")
          node.items[0]?.nodes.push(node.items[0].nodes[0] as never);
        return value;
      },
    ],
  ])("rejects %s", (_name, mutate) =>
    expect(() => cloneAndValidatePanelView(definition(), mutate())).toThrow(
      "view",
    ),
  );

  it.each<[string, (value: SettingsPanelView) => void]>([
    [
      "wrong toggle values",
      (value) => {
        const node = value.sections[0]?.nodes[1];
        if (node?.kind === "toggle") node.value = "yes" as never;
      },
    ],
    [
      "missing select choices",
      (value) => {
        const node = value.sections[0]?.nodes[3];
        if (
          node?.kind === "input" &&
          (node.input === "select" || node.input === "radio")
        )
          Reflect.deleteProperty(node, "options");
      },
    ],
    [
      "password values",
      (value) => {
        const node = value.sections[0]?.nodes[4];
        if (node?.kind === "dialog")
          Object.assign(node.dialog.fields[0], { value: "secret" });
      },
    ],
    [
      "unknown properties",
      (value) => {
        Object.assign(value, { extra: true });
      },
    ],
    [
      "unknown actions",
      (value) => {
        const node = value.sections[0]?.nodes[2];
        if (node?.kind === "button") node.action = { actionId: "missing" };
      },
    ],
    [
      "invalid action params",
      (value) => {
        const node = value.sections[0]?.nodes[2];
        if (node?.kind === "button")
          node.action = { actionId: "button", params: { deviceId: 4 } };
      },
    ],
  ])("rejects %s", (_name, mutate) => {
    const candidate = view();
    mutate(candidate);
    expect(() => cloneAndValidatePanelView(definition(), candidate)).toThrow();
  });

  const withProgress = (progress: unknown): SettingsPanelView => {
    const value = view();
    const node = value.sections[0]?.nodes[0];
    if (node?.kind === "status") node.progress = progress as never;
    return value;
  };

  it.each([
    ["none done", { completed: 0, total: 4 }],
    ["all done", { completed: 4, total: 4 }],
    ["fractional amounts", { completed: 0.5, total: 1.5 }],
  ])("accepts progress with %s", (_name, progress) => {
    expect(
      cloneAndValidatePanelView(definition(), withProgress(progress)),
    ).toEqual(withProgress(progress));
  });

  it.each([
    ["more done than the total", { completed: 5, total: 4 }],
    ["a negative amount done", { completed: -1, total: 4 }],
    ["a zero total", { completed: 0, total: 0 }],
    ["a negative total", { completed: 0, total: -4 }],
    ["an infinite total", { completed: 1, total: Number.POSITIVE_INFINITY }],
    ["a non-number amount done", { completed: Number.NaN, total: 4 }],
    ["text amounts", { completed: "1", total: "4" }],
    ["extra members", { completed: 1, total: 4, unit: "bytes" }],
    ["unknown words", "unknown"],
  ])("rejects progress with %s", (_name, progress) => {
    expect(() =>
      cloneAndValidatePanelView(definition(), withProgress(progress)),
    ).toThrow();
  });
});
