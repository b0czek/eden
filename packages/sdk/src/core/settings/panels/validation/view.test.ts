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
          format: "code",
        },
        {
          kind: "toggle",
          id: "toggle",
          label: "Enabled",
          value: true,
          disabled: true,
          disabledReason: { en: "Managed by your organization" },
          confirm: {
            title: "Turn off?",
            body: "Devices lose access.",
            tone: "danger",
            confirmLabel: "Turn off",
            cancelLabel: "Keep on",
          },
          action: { actionId: "toggle" },
        },
        {
          kind: "button",
          id: "button",
          label: "Reset",
          confirmation: "Reset the device?",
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
              disabled: true,
              disabledReason: "Offline",
              nodes: [
                {
                  kind: "status",
                  id: "health",
                  label: "Health",
                  value: "Good",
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
      "progress beyond its total",
      (value) => {
        const node = value.sections[0]?.nodes[0];
        if (node?.kind === "status") node.progress = { completed: 5, total: 4 };
      },
    ],
    [
      "unknown confirmation tones",
      (value) => {
        const node = value.sections[0]?.nodes[1];
        if (node?.kind === "toggle")
          node.confirm = {
            title: "Turn off?",
            confirmLabel: "Turn off",
            tone: "warning" as never,
          };
      },
    ],
    [
      "confirmations without a confirm label",
      (value) => {
        const node = value.sections[0]?.nodes[1];
        if (node?.kind === "toggle")
          node.confirm = { title: "Turn off?" } as never;
      },
    ],
    [
      "buttons with both confirmation forms",
      (value) => {
        const node = value.sections[0]?.nodes[2];
        if (node?.kind === "button")
          node.confirm = { title: "Reset?", confirmLabel: "Reset" };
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
});
