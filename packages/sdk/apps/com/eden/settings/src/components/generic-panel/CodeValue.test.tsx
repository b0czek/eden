import type {
  SettingsPanelGenericSnapshot,
  SettingsPanelStatusNode,
} from "@edenapp/types";
import { fireEvent, render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import GenericPanel from "../GenericPanel";

// jsdom has no layout. This stands in for the browser: each character is
// 10 px wide, each line 20 px high, and the collapsed class clamps to 3 lines.
const CHAR_WIDTH = 10;
const LINE_HEIGHT = 20;
let width = 400;
const observers = new Set<() => void>();

const lines = (element: HTMLElement) =>
  Math.max(
    1,
    Math.ceil(((element.textContent ?? "").length * CHAR_WIDTH) / width),
  );
const isCodeValue = (element: HTMLElement) =>
  element.classList.contains("setting-code-value");

beforeEach(() => {
  width = 400;
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return isCodeValue(this) ? lines(this) * LINE_HEIGHT : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get(this: HTMLElement) {
      if (!isCodeValue(this)) return 0;
      const shown = this.classList.contains("setting-code-collapsed")
        ? Math.min(lines(this), 3)
        : lines(this);
      return shown * LINE_HEIGHT;
    },
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly notify: () => void;
      constructor(callback: () => void) {
        this.notify = () => callback();
      }
      observe() {
        observers.add(this.notify);
      }
      disconnect() {
        observers.delete(this.notify);
      }
    },
  );
});

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
  vi.unstubAllGlobals();
  observers.clear();
});

const resizeTo = (next: number) => {
  width = next;
  for (const notify of observers) notify();
};

const status = (
  value: string,
  format?: SettingsPanelStatusNode["format"],
): SettingsPanelStatusNode => ({
  kind: "status",
  id: "key",
  label: "Host key",
  value,
  ...(format ? { format } : {}),
});

const panel = (
  node: SettingsPanelStatusNode,
  placement: "section" | "collection row" = "section",
): SettingsPanelGenericSnapshot => ({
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
          placement === "section"
            ? node
            : {
                kind: "collection",
                id: "devices",
                label: "Devices",
                items: [{ id: "one", title: "One", nodes: [node] }],
              },
        ],
      },
    ],
  },
});

const renderPanel = (initial: SettingsPanelGenericSnapshot) => {
  const [snapshot, setSnapshot] = createSignal(initial);
  const view = render(() => (
    <GenericPanel
      panel={snapshot()}
      busyActions={() => new Set()}
      onAction={async () => ({ success: true })}
    />
  ));
  const code = () => view.container.querySelector("code");
  const toggle = () =>
    view.container.querySelector<HTMLButtonElement>("button[aria-controls]");
  return { view, setSnapshot, code, toggle };
};

// 40 characters per line at the default width.
const threeLines = "a".repeat(120);
const fiveLines = "b".repeat(200);

describe("status code values", () => {
  it("shows a text value as plain text and a code value in a code element", () => {
    const text = renderPanel(panel(status("SHA256:abc")));
    expect(text.code()).toBeNull();
    expect(text.view.getByText("SHA256:abc").tagName).toBe("SPAN");
    text.view.unmount();

    const code = renderPanel(panel(status("SHA256:abc", "code")));
    expect(code.code()?.textContent).toBe("SHA256:abc");
  });

  it("shows no expand button when the value fits in three lines", () => {
    const { code, toggle } = renderPanel(panel(status(threeLines, "code")));
    expect(code()?.textContent).toBe(threeLines);
    expect(toggle()).toBeNull();
  });

  it.each(["section", "collection row"] as const)(
    "collapses a longer value in a %s and lets the operator expand it",
    (placement) => {
      const { code, toggle } = renderPanel(
        panel(status(fiveLines, "code"), placement),
      );
      const button = toggle();
      assert(button);
      expect(button.getAttribute("aria-controls")).toBe(code()?.id);
      expect(button.getAttribute("aria-expanded")).toBe("false");
      expect(button.textContent).toBe("Show full value");
      expect(button.querySelector("svg")).not.toBeNull();
      expect(code()?.classList.contains("setting-code-collapsed")).toBe(true);

      fireEvent.click(button);
      expect(button.getAttribute("aria-expanded")).toBe("true");
      expect(button.textContent).toBe("Show less");
      expect(code()?.classList.contains("setting-code-collapsed")).toBe(false);

      fireEvent.click(button);
      expect(button.getAttribute("aria-expanded")).toBe("false");
      expect(code()?.classList.contains("setting-code-collapsed")).toBe(true);
    },
  );

  it("measures again when the value changes", () => {
    const { setSnapshot, toggle } = renderPanel(
      panel(status(fiveLines, "code")),
    );
    expect(toggle()).not.toBeNull();

    setSnapshot(panel(status(threeLines, "code")));
    expect(toggle()).toBeNull();

    setSnapshot(panel(status(fiveLines, "code")));
    expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
  });

  it("measures again when the available width changes", () => {
    const { code, toggle } = renderPanel(panel(status(threeLines, "code")));
    expect(toggle()).toBeNull();

    resizeTo(200);
    const button = toggle();
    assert(button);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");

    // Wide enough again while expanded: the button goes, and the value is
    // collapsed for the next time it does not fit.
    resizeTo(1000);
    expect(toggle()).toBeNull();
    expect(code()?.classList.contains("setting-code-collapsed")).toBe(true);
  });

  it("keeps the button while the expanded value would still be clamped", () => {
    const { toggle } = renderPanel(panel(status(threeLines, "code")));
    resizeTo(200);
    const button = toggle();
    assert(button);
    fireEvent.click(button);

    // Four lines at this width: nothing overflows while expanded, but the
    // collapsed value would still hide one line.
    resizeTo(300);
    expect(toggle()).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("moves focus to the value when the focused button goes away", () => {
    const { code, toggle } = renderPanel(panel(status(threeLines, "code")));
    resizeTo(200);
    const button = toggle();
    assert(button);
    button.focus();

    resizeTo(1000);
    expect(toggle()).toBeNull();
    expect(document.activeElement).toBe(code());
  });

  it("describes the button with the row label", () => {
    const { view } = renderPanel(panel(status(fiveLines, "code")));
    view.getByRole("button", {
      name: "Show full value",
      description: "Host key",
    });
  });
});
