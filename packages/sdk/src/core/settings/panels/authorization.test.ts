import type {
  SettingsPanelButtonNode,
  SettingsPanelNode,
} from "@edenapp/types";
import {
  panelDefinition,
  panelUser,
} from "../../../../tests/support/settings/panels";
import { fromPromise } from "../../effects/io";
import {
  actionAuthorization,
  applyActionAuthorization,
  canOpenPanel,
  collectPanelGrantOptions,
  hasUserGrant,
} from "./authorization";
import type { SettingsPanelRecord } from "./types";

const record = (
  overrides: Partial<SettingsPanelRecord> = {},
): SettingsPanelRecord => ({
  definition: panelDefinition(),
  provider: {
    load: () => fromPromise(async () => ({ sections: [] })),
    actions: { toggle: () => fromPromise(async () => undefined) },
  },
  source: "host",
  renderer: "generic",
  token: Symbol("panel"),
  visible: true,
  ...overrides,
});

describe("SettingsPanelAuthorization", () => {
  it("combines visibility, panel grants, ancestors, wildcards, and vendor access", () => {
    expect(canOpenPanel(record(), panelUser(["panels/network"]))).toBe(true);
    expect(canOpenPanel(record(), panelUser(["panels/*"]))).toBe(true);
    expect(canOpenPanel(record({ visible: false }), panelUser(["*"]))).toBe(
      false,
    );
    expect(
      canOpenPanel(record(), panelUser(["panels/network"]), [
        record({ visible: false }),
      ]),
    ).toBe(false);
    expect(hasUserGrant(panelUser([], { role: "vendor" }), "private")).toBe(
      true,
    );
  });

  it("authorizes actions and builds grants without loading providers", () => {
    const protectedRecord = record({
      definition: panelDefinition({
        actions: [
          {
            id: "toggle",
            label: "Change network",
            grant: "panels/network/write",
            value: { type: "boolean" },
          },
        ],
      }),
    });
    expect(
      actionAuthorization(protectedRecord, panelUser(["panels/network"])),
    ).toEqual([{ id: "toggle", authorized: false }]);
    expect(collectPanelGrantOptions([protectedRecord])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ grant: "panels/network", kind: "panel" }),
        expect.objectContaining({
          grant: "panels/network/write",
          label: "Change network",
          kind: "panel-action",
        }),
      ]),
    );
  });

  it("disables denied action nodes, including collection rows, and says why", () => {
    const denied = (
      kind: "button" | "toggle" | "input" | "dialog",
    ): SettingsPanelNode => {
      const base = { id: kind, label: kind, action: { actionId: "denied" } };
      switch (kind) {
        case "button":
          return { ...base, kind };
        case "toggle":
          return { ...base, kind, value: true };
        case "input":
          return { ...base, kind, input: "text", value: "" };
        case "dialog":
          return {
            ...base,
            kind,
            buttonLabel: "Open",
            dialog: {
              title: "Edit",
              fields: [],
              submitLabel: "Save",
              cancelLabel: "Cancel",
            },
          };
      }
    };
    const button = (
      id: string,
      actionId: string,
      extra: { disabled?: boolean; disabledReason?: string } = {},
    ): SettingsPanelButtonNode => ({
      kind: "button",
      id,
      label: id,
      action: { actionId },
      ...extra,
    });
    const kinds = ["button", "toggle", "input", "dialog"] as const;
    const authorized = applyActionAuthorization(
      {
        sections: [
          {
            id: "main",
            nodes: [
              ...kinds.map(denied),
              {
                kind: "collection",
                id: "rows",
                label: "Rows",
                items: [
                  {
                    id: "one",
                    title: "One",
                    nodes: [
                      button("remove", "denied"),
                      button("reset", "denied", {
                        disabled: true,
                        disabledReason: "Device is offline",
                      }),
                      button("restart", "denied", {
                        disabledReason: "Device is offline",
                      }),
                      button("rename", "allowed", {
                        disabled: true,
                        disabledReason: "Device is offline",
                      }),
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      new Map([
        ["denied", false],
        ["allowed", true],
      ]),
    );
    const missingGrant = {
      disabled: true,
      disabledReason: { en: expect.any(String), pl: expect.any(String) },
    };
    expect(authorized.sections[0]?.nodes).toMatchObject([
      ...kinds.map(() => missingGrant),
      {
        items: [
          {
            nodes: [
              missingGrant,
              { disabled: true, disabledReason: "Device is offline" },
              missingGrant,
              { disabled: true, disabledReason: "Device is offline" },
            ],
          },
        ],
      },
    ]);
  });
});
