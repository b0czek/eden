import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, Show } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRememberedSignal,
  PageStorage,
  PageStorageScope,
} from "./PageStorage.js";

function Search(props: { name?: string }) {
  const [text, setText] = createRememberedSignal("search", "");
  return (
    <input
      aria-label={props.name ?? "search"}
      value={text()}
      onInput={(event) => setText(event.currentTarget.value)}
    />
  );
}

const field = (name = "search") =>
  screen.getByRole<HTMLInputElement>("textbox", { name });
const type = (value: string) => fireEvent.input(field(), { target: { value } });

describe("PageStorage", () => {
  afterEach(cleanup);

  it("keeps a value per scope while its view is unmounted or shows another scope", () => {
    const [shown, setShown] = createSignal(true);
    const [project, setProject] = createSignal("a");
    render(() => (
      <PageStorage>
        <PageStorageScope id={project()}>
          <Show when={shown()}>
            <Search />
          </Show>
        </PageStorageScope>
      </PageStorage>
    ));

    type("drill");
    setShown(false);
    setShown(true);
    expect(field().value).toBe("drill");

    setProject("b");
    expect(field().value).toBe("");
    type("mill");

    setShown(false);
    setProject("a");
    setShown(true);
    expect(field().value).toBe("drill");
    setProject("b");
    expect(field().value).toBe("mill");
  });

  it("drops the oldest folders but not the values in use", () => {
    const [folder, setFolder] = createSignal(0);
    render(() => (
      <PageStorage>
        <PageStorageScope id="pinned">
          <Search name="pinned" />
        </PageStorageScope>
        <PageStorageScope id={folder()}>
          <Search />
        </PageStorageScope>
      </PageStorage>
    ));
    fireEvent.input(field("pinned"), { target: { value: "kept" } });
    for (let id = 0; id < 300; id += 1) {
      setFolder(id);
      type(`text ${id}`);
    }

    setFolder(299);
    expect(field().value).toBe("text 299");
    setFolder(200);
    expect(field().value).toBe("text 200");
    setFolder(0);
    expect(field().value).toBe("");
    expect(field("pinned").value).toBe("kept");
  });

  it("warns when two mounted components share a key", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const [twice, setTwice] = createSignal(false);
    render(() => (
      <PageStorage>
        <Show when={twice()} fallback={<Search />}>
          <Search name="first" />
          <Search name="second" />
        </Show>
      </PageStorage>
    ));
    await Promise.resolve();
    expect(warn).not.toHaveBeenCalled();

    setTwice(true);
    await Promise.resolve();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("search"));
    warn.mockRestore();
  });

  it("fails clearly without a provider", () => {
    expect(() => render(() => <Search />)).toThrow("inside PageStorage");
  });
});
