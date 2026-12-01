import { fireEvent, render } from "@solidjs/testing-library";
import { afterEach, expect, it, vi } from "vitest";
import GenericPanel from "../GenericPanel";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("offers an expand button only for a code value that overflows three lines", () => {
  // jsdom has no layout: a value is one 20 px line per 40 characters, and
  // the collapsed box is three lines high.
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return Math.ceil((this.textContent ?? "").length / 40) * 20;
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const code = (id: string, value: string) =>
    ({ kind: "status", id, label: id, value, format: "code" }) as const;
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
                code("fits", "a".repeat(120)),
                code("long", "b".repeat(200)),
              ],
            },
          ],
        },
      }}
      busyActions={() => new Set()}
      onAction={async () => ({ success: true })}
    />
  ));
  const [button, ...others] = view.getAllByRole("button");
  expect(others).toHaveLength(0);
  const value = document.getElementById(
    button?.getAttribute("aria-controls") ?? "",
  );
  expect(value?.classList.contains("setting-code-collapsed")).toBe(true);
  fireEvent.click(button as HTMLElement);
  expect(value?.classList.contains("setting-code-collapsed")).toBe(false);
});
