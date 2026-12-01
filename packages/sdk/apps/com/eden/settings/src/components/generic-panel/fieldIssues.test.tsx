import type {
  SettingsPanelDialogField,
  SettingsPanelInputNode,
  SettingsPanelValidation,
} from "@edenapp/types";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PanelAction } from "../../types";
import GenericPanel from "../GenericPanel";

type DialogTextInput = "text" | "textarea" | "password";
type Control = HTMLInputElement | HTMLTextAreaElement;

const views: { unmount(): void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
});

const showPanel = (node: SettingsPanelInputNode | SettingsPanelDialogField) => {
  const onAction = vi.fn<PanelAction>(async () => ({ success: true }));
  const view = render(() => (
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
  views.push(view);
  return { onAction };
};

/** An input node, committed when the control loses focus. */
const inputNode = (
  input: "text" | "textarea" | "number",
  validation: SettingsPanelValidation,
  value: string | number = input === "number" ? 5 : "start",
) => {
  const { onAction } = showPanel({
    kind: "input",
    id: "value",
    label: "Value",
    ...(input === "number"
      ? { input, value: value as number }
      : { input, value: `${value}` }),
    validation,
    action: { actionId: "save" },
  } as SettingsPanelInputNode);
  const control = screen.getByLabelText("Value") as Control;
  return {
    view: screen,
    control,
    enter: async (text: string) => {
      await fireEvent.input(control, { target: { value: text } });
      await fireEvent.blur(control);
    },
    sent: () => onAction.mock.calls.map((call) => call[2]?.value),
  };
};

/** A dialog with one field, sent when the dialog form is submitted. */
const dialogField = async (
  input: DialogTextInput | "number",
  validation: SettingsPanelValidation,
) => {
  const { onAction } = showPanel({
    id: "value",
    label: "Value",
    input,
    validation,
  } as SettingsPanelDialogField);
  await fireEvent.click(screen.getByText("Open"));
  const form = document.querySelector<HTMLFormElement>('form[role="dialog"]');
  if (!form) throw new Error("missing dialog");
  const control = screen.getByLabelText("Value") as Control;
  return {
    view: screen,
    control,
    enter: async (text: string) => {
      await fireEvent.input(control, { target: { value: text } });
      await fireEvent.submit(form);
    },
    sent: () => onAction.mock.calls.map((call) => call[2]?.fields),
  };
};

/** The browser reports text that is not a number as an empty, bad input. */
const typeNotANumber = async (control: Control) => {
  Object.defineProperty(control, "validity", {
    configurable: true,
    get: () => ({ badInput: true }),
  });
  await fireEvent.input(control, { target: { value: "" } });
};

const formatMessage = "Enter a value in the expected format.";

describe("view field rules", () => {
  it.each(["text", "textarea"] as const)(
    "matches a pattern against the whole value of a %s input node",
    async (input) => {
      const field = inputNode(input, { pattern: "[a-z]+" });
      await field.enter("abc 123");
      expect(field.view.getByText(formatMessage)).toBeTruthy();
      expect(field.control.value).toBe("abc 123");
      expect(field.sent()).toEqual([]);

      await field.enter("abc");
      expect(field.view.queryByText(formatMessage)).toBeNull();
      expect(field.sent()).toEqual(["abc"]);
    },
  );

  it.each(["text", "textarea", "password"] as const)(
    "matches a pattern against the whole value of a %s dialog field",
    async (input) => {
      const field = await dialogField(input, { pattern: "[a-z]+" });
      await field.enter("abc 123");
      expect(field.view.getByText(formatMessage)).toBeTruthy();
      expect(field.sent()).toEqual([]);

      await field.enter("abc");
      expect(field.sent()).toEqual([{ value: "abc" }]);
    },
  );

  it("keeps a number that breaks a rule in an input node with a message", async () => {
    const field = inputNode("number", { min: 1 });
    await field.enter("0");
    expect(field.view.getByText("Enter 1 or more.")).toBeTruthy();
    expect(field.control.value).toBe("0");
    expect(field.sent()).toEqual([]);

    await field.enter("1");
    expect(field.view.queryByText("Enter 1 or more.")).toBeNull();
    expect(field.sent()).toEqual([1]);
  });

  it("blocks a dialog number that breaks a rule with a message", async () => {
    const field = await dialogField("number", { min: 1 });
    await field.enter("0");
    expect(field.view.getByText("Enter 1 or more.")).toBeTruthy();
    expect(field.sent()).toEqual([]);

    await field.enter("1");
    expect(field.sent()).toEqual([{ value: 1 }]);
  });

  it("matches Unicode property escapes in a view pattern", async () => {
    const field = inputNode("text", { pattern: "\\p{Lu}+" });
    await field.enter("abc");
    expect(field.view.getByText(formatMessage)).toBeTruthy();
    expect(field.sent()).toEqual([]);

    await field.enter("ABC");
    expect(field.sent()).toEqual(["ABC"]);
  });

  it("ignores a view pattern that does not compile", async () => {
    const field = inputNode("text", { pattern: "[\\w-]" });
    await field.enter("not one word character");
    expect(field.view.queryByText(formatMessage)).toBeNull();
    expect(field.sent()).toEqual(["not one word character"]);
  });

  it.each(["text", "textarea"] as const)(
    "sends an empty optional %s input node despite its text rules",
    async (input) => {
      const field = inputNode(input, { minLength: 3, pattern: "[a-z]+" });
      await field.enter("");
      expect(field.sent()).toEqual([""]);
    },
  );

  it.each(["text", "textarea", "password"] as const)(
    "sends an empty optional %s dialog field despite its text rules",
    async (input) => {
      const field = await dialogField(input, {
        minLength: 3,
        pattern: "[a-z]+",
      });
      await field.enter("");
      expect(field.sent()).toEqual([{ value: "" }]);
    },
  );

  it.each(["text", "textarea"] as const)(
    "requires text in a required %s input node",
    async (input) => {
      const field = inputNode(input, { required: true });
      await field.enter("");
      expect(field.view.getByText("This field is required.")).toBeTruthy();
      expect(field.sent()).toEqual([]);
    },
  );

  it.each(["text", "textarea", "password"] as const)(
    "requires text in a required %s dialog field",
    async (input) => {
      const field = await dialogField(input, { required: true });
      await field.enter("");
      expect(field.view.getByText("This field is required.")).toBeTruthy();
      expect(field.sent()).toEqual([]);
    },
  );

  it("does not send text that is not a number from an input node", async () => {
    const field = inputNode("number", {});
    await typeNotANumber(field.control);
    await fireEvent.blur(field.control);
    expect(field.view.getByText("Enter a number.")).toBeTruthy();
    expect(field.sent()).toEqual([]);
  });

  it("does not send text that is not a number from a dialog field", async () => {
    const field = await dialogField("number", {});
    await typeNotANumber(field.control);
    const form = field.control.form;
    if (!form) throw new Error("missing dialog");
    await fireEvent.submit(form);
    expect(field.view.getByText("Enter a number.")).toBeTruthy();
    expect(field.sent()).toEqual([]);
  });

  it("asks for a value in an emptied required number input node", async () => {
    const field = inputNode("number", { required: true }, 80);
    await field.enter("");
    expect(field.view.getByText("This field is required.")).toBeTruthy();
    expect(field.sent()).toEqual([]);
  });

  it("asks for a value in an emptied required number dialog field", async () => {
    const field = await dialogField("number", { required: true });
    await field.enter("");
    expect(field.view.getByText("This field is required.")).toBeTruthy();
    expect(field.sent()).toEqual([]);
  });

  it("shows the panel's value again in an emptied optional number input node", async () => {
    const field = inputNode("number", { min: 1 }, 80);
    await field.enter("");
    expect(field.control.value).toBe("80");
    expect(field.view.queryByText("Enter 1 or more.")).toBeNull();
    expect(field.sent()).toEqual([]);
  });

  it("leaves an emptied optional number dialog field out of the sent fields", async () => {
    const field = await dialogField("number", { min: 1 });
    await field.enter("");
    expect(field.sent()).toEqual([undefined]);
  });
});
