import { setupI18n } from "@edenapp/babel/solid";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@solidjs/testing-library";
import { createSignal, onMount } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Notices } from "./createNotices.js";
import { NoticeProvider, useNotices } from "./NoticeProvider.js";

const app = setupI18n({ resources: {} });

describe("NoticeProvider", () => {
  afterEach(() => {
    cleanup();
    app.setLocale("en");
  });

  it("announces danger as an alert and others politely, lets the user dismiss them, and hides extra notices", () => {
    function Reporter() {
      const notices = useNotices();
      onMount(() => {
        for (const title of ["a", "b", "c", "d"]) {
          notices.report({ severity: "warning", title });
        }
        notices.report({ severity: "danger", title: "write failed" });
      });
      return null;
    }

    render(() => (
      <NoticeProvider>
        <Reporter />
      </NoticeProvider>
    ));

    expect(screen.getByRole("alert").textContent).toContain("write failed");
    const announced = within(screen.getByRole("status"));
    expect(announced.getByText("d")).toBeTruthy();
    expect(announced.getByText("c")).toBeTruthy();
    expect(announced.queryByText("b")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "2 more" }));
    expect(announced.getByText("b")).toBeTruthy();
    expect(announced.getByText("a")).toBeTruthy();

    const dismissButtons = screen.getAllByRole("button", { name: "Dismiss" });
    fireEvent.click(dismissButtons[0]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps focus on the dismiss button when a keyed notice is replaced", () => {
    let notices!: Notices;
    function Reporter() {
      notices = useNotices();
      return null;
    }

    render(() => (
      <NoticeProvider>
        <Reporter />
      </NoticeProvider>
    ));

    notices.report({ severity: "warning", title: "limit", key: "feed" });
    notices.report({ severity: "warning", title: "speed" });
    const [, dismiss] = screen.getAllByRole("button", { name: "Dismiss" });
    dismiss.focus();
    notices.report({ severity: "warning", title: "limit again", key: "feed" });

    expect(screen.getByText("limit again")).toBeTruthy();
    expect(document.activeElement).toBe(dismiss);
    expect(screen.getAllByRole("button", { name: "Dismiss" })[1]).toBe(dismiss);
  });

  it("gives condition notices no dismiss button", () => {
    function Condition() {
      const [offline] = createSignal(true);
      useNotices().condition(offline, {
        severity: "warning",
        title: "offline",
      });
      return null;
    }

    render(() => (
      <NoticeProvider>
        <Condition />
      </NoticeProvider>
    ));

    expect(screen.getByRole("status").textContent).toContain("offline");
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("runs a notice's action from its button and disables the button until the action settles", async () => {
    let notices!: Notices;
    function Reporter() {
      notices = useNotices();
      return null;
    }
    render(() => (
      <NoticeProvider>
        <Reporter />
      </NoticeProvider>
    ));

    let finish!: () => void;
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    notices.report({
      severity: "warning",
      title: "sync paused",
      key: "sync",
      action: { label: "Retry", run },
    });
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
    const retry = screen.getByRole("button", { name: "Retry" });

    fireEvent.click(retry);
    expect(run).toHaveBeenCalledTimes(1);
    expect((retry as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(retry);
    expect(run).toHaveBeenCalledTimes(1);

    finish();
    await vi.waitFor(() =>
      expect((retry as HTMLButtonElement).disabled).toBe(false),
    );

    const resume = vi.fn();
    notices.report({
      severity: "warning",
      title: "sync paused again",
      key: "sync",
      action: { label: "Resume", run: resume },
    });
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it("follows the action's disabled state", () => {
    const [busy, setBusy] = createSignal(true);
    function Condition() {
      useNotices().condition(() => true, {
        severity: "info",
        title: "file changed",
        action: { label: "Reload", run: () => {}, disabled: busy },
      });
      return null;
    }
    render(() => (
      <NoticeProvider>
        <Condition />
      </NoticeProvider>
    ));

    const reload = screen.getByRole("button", {
      name: "Reload",
    }) as HTMLButtonElement;
    expect(reload.disabled).toBe(true);
    setBusy(false);
    expect(reload.disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("logs and reports an action that fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("file is gone");
    function Condition() {
      useNotices().condition(() => true, {
        severity: "info",
        title: "file changed",
        action: {
          label: "Reload",
          failureTitle: "Could not reload the file",
          run: () => {
            throw failure;
          },
        },
      });
      return null;
    }
    render(() => (
      <NoticeProvider>
        <Condition />
      </NoticeProvider>
    ));

    const reload = screen.getByRole("button", { name: "Reload" });
    fireEvent.click(reload);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not reload the file");
    expect(alert.textContent).toContain("file is gone");
    expect(log).toHaveBeenCalledWith("Could not reload the file", failure);

    await vi.waitFor(() =>
      expect((reload as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(reload);
    await vi.waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("2"),
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    log.mockRestore();
  });

  it("labels its controls in the app's language", () => {
    app.setLocale("pl");
    function Reporter() {
      const notices = useNotices();
      onMount(() => {
        for (const title of ["a", "b", "c", "d"]) {
          notices.report({ severity: "warning", title });
        }
      });
      return null;
    }

    render(() => (
      <NoticeProvider>
        <Reporter />
      </NoticeProvider>
    ));

    expect(screen.getByRole("button", { name: "Więcej: 1" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Zamknij" })).toHaveLength(3);
  });
});
