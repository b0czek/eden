/** Accented forms offered by a long press, in the order they are shown. */
const VARIANTS: Record<string, readonly string[]> = {
  a: ["ą"],
  c: ["ć"],
  e: ["ę"],
  l: ["ł"],
  n: ["ń"],
  o: ["ó"],
  s: ["ś"],
  z: ["ż", "ź"],
};

const LONG_PRESS_MS = 450;

/** simple-keyboard's own mark of a held key. */
const HELD_KEY_CLASS = "hg-activeButton";

export interface LetterVariants {
  letters: readonly string[];
  selected: number;
  /** Bounds of the first form, in the keyboard page. */
  left: number;
  top: number;
  width: number;
  height: number;
}

interface LetterVariantOptions {
  onPress: (letter: string) => void;
  /** Replaces the letter typed by the press. */
  onChoose: (variant: string) => void;
  onChange: (variants: LetterVariants | null) => void;
}

const variantsOf = (key: string): readonly string[] | undefined => {
  const variants = VARIANTS[key.toLowerCase()];
  return key === key.toLowerCase()
    ? variants
    : variants?.map((variant) => variant.toUpperCase());
};

const placeVariants = (
  key: DOMRect,
  letters: readonly string[],
): LetterVariants => ({
  letters,
  selected: 0,
  width: key.width,
  height: key.height,
  // Above the finger, or beside it when the key is in the top row.
  ...(key.top >= key.height
    ? { left: key.left, top: key.top - key.height }
    : { left: key.right, top: key.top }),
});

/**
 * Handles the presses of letters that have accented forms. The letter is typed
 * at once; holding it shows the forms, sliding sideways changes the choice, and
 * lifting the finger replaces the letter. Sliding off the forms keeps it.
 */
export const createLetterVariantPointerDownHandler = ({
  onPress,
  onChoose,
  onChange,
}: LetterVariantOptions) => {
  let endPress: (() => void) | undefined;

  return (event: PointerEvent) => {
    // The next key ends a press that is still held.
    endPress?.();

    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>(".hg-button")
        : null;
    const key = button?.dataset.skbtn ?? "";
    const letters = variantsOf(key);
    if (!button || !letters || event.button !== 0) return;

    // Without this the key would repeat while it is held.
    event.stopPropagation();
    button.classList.add(HELD_KEY_CLASS);
    const bounds = button.getBoundingClientRect();
    const startX = event.clientX;
    let variants: LetterVariants | null = null;

    const show = (next: LetterVariants | null) => {
      variants = next;
      onChange(next);
    };
    const timer = setTimeout(
      () => show(placeVariants(bounds, letters)),
      LONG_PRESS_MS,
    );

    const move = (moveEvent: PointerEvent) => {
      if (!variants || moveEvent.pointerId !== event.pointerId) return;
      const steps = Math.round((moveEvent.clientX - startX) / bounds.width);
      const selected = letters[steps] ? steps : -1;
      if (selected !== variants.selected) show({ ...variants, selected });
    };
    const end = () => {
      clearTimeout(timer);
      button.classList.remove(HELD_KEY_CLASS);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", lift, true);
      window.removeEventListener("pointercancel", lift, true);
      endPress = undefined;
      if (variants) show(null);
    };
    const lift = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== event.pointerId) return;
      const chosen = endEvent.type === "pointerup" && variants?.selected;
      end();
      if (typeof chosen === "number" && letters[chosen])
        onChoose(letters[chosen]);
    };

    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", lift, true);
    window.addEventListener("pointercancel", lift, true);
    endPress = end;
    onPress(key);
  };
};
