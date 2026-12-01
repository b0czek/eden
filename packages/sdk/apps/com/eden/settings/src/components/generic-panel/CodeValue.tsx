import { FiChevronDown, FiChevronUp } from "solid-icons/fi";
import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { t } from "../../i18n";

const COLLAPSED = "setting-code-collapsed";

/**
 * A status value in code format. It shows three lines at most until the
 * operator expands it. The toggle exists only while the value is longer than
 * those three lines at the current width.
 */
export default function CodeValue(props: {
  id: string;
  /** The row label, so the toggle is announced with the value it shows. */
  labelId: string;
  text: string;
}) {
  let element!: HTMLElement;
  let toggle: HTMLButtonElement | undefined;
  const [overflows, setOverflows] = createSignal(false);
  const [expanded, setExpanded] = createSignal(false);

  // Measure in the collapsed layout, also while expanded. The class is put
  // back before the browser paints, so the operator does not see a change.
  const measure = () => {
    const wasCollapsed = element.classList.contains(COLLAPSED);
    element.classList.add(COLLAPSED);
    const result = element.scrollHeight > element.clientHeight;
    if (!wasCollapsed) element.classList.remove(COLLAPSED);
    // The toggle is about to go. Keep focus on the value it belonged to
    // instead of losing it to the page.
    if (!result && toggle !== undefined && document.activeElement === toggle) {
      element.focus();
    }
    setOverflows(result);
    if (!result) setExpanded(false);
  };

  createEffect(() => {
    void props.text;
    measure();
  });

  onMount(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });

  return (
    <div class="setting-code">
      <code
        ref={element}
        id={props.id}
        tabIndex={-1}
        class="setting-code-value"
        classList={{ [COLLAPSED]: !expanded() }}
      >
        {props.text}
      </code>
      <Show when={overflows()}>
        <button
          ref={toggle}
          type="button"
          class="eden-btn eden-btn-ghost"
          aria-controls={props.id}
          aria-describedby={props.labelId}
          aria-expanded={expanded()}
          onClick={() => setExpanded((current) => !current)}
        >
          <Show when={expanded()} fallback={<FiChevronDown aria-hidden />}>
            <FiChevronUp aria-hidden />
          </Show>
          {expanded() ? t("settings.showLess") : t("settings.showMore")}
        </button>
      </Show>
    </div>
  );
}
