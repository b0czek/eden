import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it } from "vitest";
import { createDialogs } from "./createDialogs.js";
import { DialogHost } from "./DialogHost.js";

describe("createDialogs", () => {
  afterEach(cleanup);

  it("closes a dialog as cancelled when its signal aborts, open or queued", async () => {
    const dialogs = createDialogs();
    render(() => <DialogHost dialogs={dialogs} />);
    const first = new AbortController();
    const second = new AbortController();
    const firstResult = dialogs.confirm({
      title: "Remove device",
      signal: first.signal,
    });
    const secondResult = dialogs.confirm({
      title: "Reset device",
      signal: second.signal,
    });
    const third = dialogs.confirm({ title: "Restart" });

    second.abort();
    first.abort();

    expect(await firstResult).toBe(false);
    expect(await secondResult).toBe(false);
    expect((await screen.findByRole("dialog")).textContent).toContain(
      "Restart",
    );
    dialogs.cancel();
    expect(await third).toBe(false);
  });
});
