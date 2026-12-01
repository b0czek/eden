import type {
  SettingsPanelDialogField,
  SettingsPanelInputNode,
  SettingsPanelValidation,
} from "@edenapp/types";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, expect, it, vi } from "vitest";
import type { PanelAction } from "../../types";
import GenericPanel from "../GenericPanel";

afterEach(cleanup);

const showPanel = (node: SettingsPanelInputNode | SettingsPanelDialogField) => {
  const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
  render(() => (
    <GenericPanel
      panel={{
        id: "test.panel",
        title: "Test",
        source: "host",
        renderer: "generic",
        actions: [],
        view: {
          sections: [
            {
              id: "main",
              nodes: [
                "kind" in node
                  ? node
                  : {
                      kind: "dialog",
                      id: "edit",
                      label: "Edit",
                      buttonLabel: "Open",
                      action: { actionId: "save" },
                      dialog: {
                        title: "Edit",
                        fields: [node],
                        submitLabel: "Save",
                        cancelLabel: "Cancel",
                      },
                    },
              ],
            },
          ],
        },
      }}
      busyActions={() => new Set()}
      onAction={onAction}
    />
  ));
  return () => onAction.mock.calls.map((call) => call[2]);
};

const control = () => screen.getByLabelText("Value") as HTMLInputElement;

/** Enters text in an input node; it is committed when the control loses focus. */
const enterInInputNode = async (
  node: Pick<SettingsPanelInputNode, "input" | "value">,
  validation: SettingsPanelValidation,
  text: string,
) => {
  const sent = showPanel({
    kind: "input",
    id: "value",
    label: "Value",
    ...node,
    validation,
    action: { actionId: "save" },
  } as SettingsPanelInputNode);
  await fireEvent.input(control(), { target: { value: text } });
  await fireEvent.blur(control());
  return sent;
};

it("keeps a number that breaks a rule in an input node with a message", async () => {
  const sent = await enterInInputNode(
    { input: "number", value: 5 },
    { min: 1 },
    "0",
  );
  expect(screen.getByText("Enter 1 or more.")).toBeTruthy();
  expect(control().value).toBe("0");
  expect(sent()).toEqual([]);
});

it("blocks a dialog field that breaks a rule with a message", async () => {
  const sent = showPanel({
    id: "value",
    label: "Value",
    input: "number",
    validation: { min: 1 },
  });
  await fireEvent.click(screen.getByText("Open"));
  await fireEvent.input(control(), { target: { value: "0" } });
  const form = control().form;
  if (!form) throw new Error("missing dialog form");
  await fireEvent.submit(form);
  expect(screen.getByText("Enter 1 or more.")).toBeTruthy();
  expect(sent()).toEqual([]);
});

it.each([
  // Whole-value match, like HTML's pattern attribute.
  ["[a-z]+", "abc 123", false],
  // Compiled with the v flag, so property escapes work.
  ["\\p{Lu}+", "ABC", true],
  // A pattern that does not compile is ignored.
  ["[\\w-]", "not one word", true],
])(
  "applies view pattern %s to %j (sent: %s)",
  async (pattern, text, isSent) => {
    const sent = await enterInInputNode(
      { input: "text", value: "start" },
      { pattern },
      text,
    );
    expect(sent()).toEqual(isSent ? [{ value: text }] : []);
    expect(
      screen.queryByText("Enter a value in the expected format.") === null,
    ).toBe(isSent);
  },
);
