import { createSignal, For, Show } from "solid-js";
import { render } from "solid-js/web";
import {
  PageStorage,
  PageStorageScope,
  rememberScroll,
  savedScrollTop,
} from "../../../../solid-kit/src/page-storage.js";

const ROW_HEIGHT = 40;
const [shown, setShown] = createSignal(true);
const [hidden, setHidden] = createSignal(false);
const [project, setProject] = createSignal("a");
const [count, setCount] = createSignal(100);
const [current, setCurrent] = createSignal<number>();
const [savedTop, setSavedTop] = createSignal<number>();

function Rows() {
  // Renders while it scrolls, as a virtualized list does.
  const [renderedTop, setRenderedTop] = createSignal(0);
  setSavedTop(savedScrollTop("rows", { current }));
  return (
    <div
      id="list"
      ref={rememberScroll("rows", { current })}
      onScroll={(event) => setRenderedTop(event.currentTarget.scrollTop)}
      style={{ height: "200px", "overflow-y": "auto" }}
    >
      <Show when={renderedTop()} keyed>
        {(top) => <i data-top={top} />}
      </Show>
      <For each={Array.from({ length: count() }, (_, index) => index)}>
        {(index) => (
          <div
            style={{ height: `${ROW_HEIGHT}px` }}
            aria-current={index === current() ? "true" : undefined}
          >
            {index}
          </div>
        )}
      </For>
    </div>
  );
}

render(
  () => (
    <PageStorage>
      <PageStorageScope id={project()}>
        <div style={{ display: hidden() ? "none" : undefined }}>
          <Show when={shown()} keyed>
            <Rows />
          </Show>
        </div>
      </PageStorageScope>
    </PageStorage>
  ),
  document.body,
);

export const controls = {
  setShown,
  setHidden,
  setProject,
  setCount,
  setCurrent,
  savedTop,
};
Object.assign(window, { controls });
