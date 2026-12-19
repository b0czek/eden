/**
 * Browsers fire `change` on a text control only after user edits, never after
 * script edits. The on-screen keyboard edits controls from script, so it
 * tracks its own edits here and fires the `change` that real typing would.
 */

type TextControl = HTMLInputElement | HTMLTextAreaElement;

interface PendingEdit {
  initialValue: string;
  release(): void;
}

const pendingEdits = new WeakMap<TextControl, PendingEdit>();

const commit = (element: TextControl): void => {
  const pending = pendingEdits.get(element);
  if (!pending) {
    return;
  }

  pending.release();
  if (element.value !== pending.initialValue) {
    element.dispatchEvent(
      new Event("change", { bubbles: true, composed: true }),
    );
  }
};

/**
 * Call before the keyboard edits the control. The first call in a focus
 * session records the value to compare against when the edit is committed.
 */
export const trackControlEdit = (element: TextControl): void => {
  if (pendingEdits.has(element)) {
    return;
  }

  const handleBlur = () => commit(element);
  // A `change` from the browser (physical typing) already reports the edit.
  const handleChange = () => pending.release();
  const pending: PendingEdit = {
    initialValue: element.value,
    release() {
      element.removeEventListener("blur", handleBlur);
      element.removeEventListener("change", handleChange);
      pendingEdits.delete(element);
    },
  };

  element.addEventListener("blur", handleBlur);
  element.addEventListener("change", handleChange);
  pendingEdits.set(element, pending);
};

/** Fires the pending `change`, as Enter does in a single-line input. */
export const commitControlEdit = commit;
