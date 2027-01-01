/**
 * Accented forms offered by a long press, for the European languages with Latin
 * letters. The first one is chosen without sliding; the rest follow by use.
 */
const VARIANTS: Record<string, readonly string[]> = {
  a: ["ą", "ä", "á", "à", "â", "å", "ã", "æ", "ă"],
  c: ["ć", "č", "ç"],
  d: ["ď"],
  e: ["ę", "é", "è", "ê", "ë", "ě"],
  i: ["í", "î", "ï", "ì"],
  l: ["ł", "ľ", "ĺ"],
  n: ["ń", "ñ", "ň"],
  o: ["ó", "ö", "ô", "ő", "ò", "õ", "ø", "œ"],
  r: ["ř", "ŕ"],
  s: ["ś", "š", "ß", "ș"],
  t: ["ť", "ț"],
  u: ["ú", "ü", "ù", "û", "ů", "ű"],
  y: ["ý", "ÿ"],
  z: ["ż", "ź", "ž"],
};

const LONG_PRESS_MS = 450;

/** simple-keyboard's own mark of a held key. */
const HELD_KEY_CLASS = "hg-activeButton";

export interface LetterVariants {
  letters: readonly string[];
  selected: number;
  /** The first form is the rightmost one, for keys near the right edge. */
  leftwards: boolean;
  /** Where the row of forms starts, and the size of each form. */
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

/** `toUpperCase` turns ß into two letters. */
const toCapital = (letter: string) =>
  letter === "ß" ? "ẞ" : letter.toUpperCase();

const variantsOf = (key: string): readonly string[] | undefined => {
  const variants = VARIANTS[key.toLowerCase()];
  return key === key.toLowerCase() ? variants : variants?.map(toCapital);
};

const placeVariants = (
  key: DOMRect,
  letters: readonly string[],
): LetterVariants => {
  const rowWidth = key.width * letters.length;
  // Above the finger, or beside it when the key is in the top row.
  const above = key.top >= key.height;
  const rightwardsLeft = above ? key.left : key.right;
  const leftwards = rightwardsLeft + rowWidth > window.innerWidth;
  return {
    letters,
    selected: 0,
    leftwards,
    left: leftwards
      ? (above ? key.right : key.left) - rowWidth
      : rightwardsLeft,
    top: above ? key.top - key.height : key.top,
    width: key.width,
    height: key.height,
  };
};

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
      const moved = Math.round((moveEvent.clientX - startX) / bounds.width);
      const steps = variants.leftwards ? -moved : moved;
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
