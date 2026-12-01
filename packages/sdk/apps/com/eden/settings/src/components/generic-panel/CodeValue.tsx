import { FiChevronDown, FiChevronUp } from "solid-icons/fi";
import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { t } from "../../i18n";

const COLLAPSED = "setting-code-collapsed";

/**
 * A status value in code format. It shows three lines at most until the
 * operator expands it. The toggle exists only while the value is longer than
 * those three lines at the current width.
 */
export default function CodeValue(props: { id: string; text: string }) {
  let element!: HTMLElement;
  const [overflows, setOverflows] = createSignal(false);
  const [expanded, setExpanded] = createSignal(false);

  // Measure in the collapsed layout, also while expanded. The class is put
  // back before the browser paints, so the operator does not see a change.
  const measure = () => {
    const wasCollapsed = element.classList.contains(COLLAPSED);
    element.classList.add(COLLAPSED);
    const result = element.scrollHeight > element.clientHeight;
    if (!wasCollapsed) element.classList.remove(COLLAPSED);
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
        class="setting-code-value"
        classList={{ [COLLAPSED]: !expanded() }}
      >
        {props.text}
      </code>
      <Show when={overflows()}>
        <button
          type="button"
          class="eden-btn eden-btn-ghost"
          aria-controls={props.id}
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
