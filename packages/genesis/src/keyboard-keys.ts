/**
 * Canonical keyboard key syntax for global shortcuts.
 *
 * A key is zero or more modifiers in the order Ctrl, Alt, Shift, Meta,
 * then one key name, joined with "+": for example `Ctrl+Shift+R` or `F5`.
 */

const MODIFIERS = ["Ctrl", "Alt", "Shift", "Meta"] as const;
type Modifier = (typeof MODIFIERS)[number];

const MODIFIER_ALIASES: Record<string, Modifier> = {
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  meta: "Meta",
  cmd: "Meta",
  command: "Meta",
  super: "Meta",
  win: "Meta",
};

const PUNCTUATION = ["-", "=", "[", "]", "\\", ";", "'", ",", ".", "/", "`"];
const NAVIGATION = ["Tab", "Enter", "Escape"];
const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const NAMED_KEYS = [
  "Space",
  ...NAVIGATION,
  ...ARROWS,
  "Backspace",
  "Delete",
  "Insert",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Pause",
  "PrintScreen",
  "ContextMenu",
];
const KEY_ALIASES: Record<string, string> = {
  esc: "Escape",
  return: "Enter",
  del: "Delete",
  ins: "Insert",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  pgup: "PageUp",
  pgdn: "PageDown",
  spacebar: "Space",
};
const KEY_NAMES = new Map<string, string>([
  ...NAMED_KEYS.map((name) => [name.toLowerCase(), name] as const),
  ...Object.entries(KEY_ALIASES),
]);

function keyName(segment: string): string | undefined {
  if (/^[a-z0-9]$/i.test(segment)) return segment.toUpperCase();
  if (PUNCTUATION.includes(segment)) return segment;
  const lower = segment.toLowerCase();
  const fn = /^f([1-9]|1[0-9]|2[0-4])$/.exec(lower);
  if (fn) return `F${fn[1]}`;
  return KEY_NAMES.get(lower);
}

/**
 * Return the canonical form of a keyboard key, or undefined when the text
 * is not a valid key. Names and modifiers match without regard to case.
 */
export function normalizeKeyboardKey(text: string): string | undefined {
  const segments = text.trim().split("+");
  const name = keyName(segments.pop()?.trim() ?? "");
  if (!name) return undefined;
  const modifiers = new Set<Modifier>();
  for (const segment of segments) {
    const modifier = MODIFIER_ALIASES[segment.trim().toLowerCase()];
    if (!modifier || modifiers.has(modifier)) return undefined;
    modifiers.add(modifier);
  }
  return [...MODIFIERS.filter((m) => modifiers.has(m)), name].join("+");
}

const PRINTABLE = /^([A-Z0-9]|Space|[-=[\]\\;',./`])$/;
const BUILT_IN_RESERVED = new Set([
  ...["Ctrl", "Meta"].flatMap((m) =>
    ["C", "X", "V", "Z", "Y", "Shift+Z"].map((key) => `${m}+${key}`),
  ),
  "Ctrl+Insert",
  "Shift+Insert",
  "Shift+Delete",
  "Ctrl+Shift+D",
]);

/**
 * Whether a canonical key is reserved for text entry, navigation, or editing,
 * so it cannot be a default or an override. `extra` holds canonical keys a
 * consumer reserves as well.
 */
export function isReservedKeyboardKey(
  canonical: string,
  extra?: ReadonlySet<string>,
): boolean {
  if (BUILT_IN_RESERVED.has(canonical) || extra?.has(canonical)) return true;
  const name = canonical.replace(/^Shift\+/, "");
  if (name.includes("+")) return false;
  return (
    PRINTABLE.test(name) || NAVIGATION.includes(name) || ARROWS.includes(name)
  );
}

const CODE_NAMES: Record<string, string> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
  NumpadEnter: "Enter",
  NumpadSubtract: "-",
  NumpadDecimal: ".",
  NumpadDivide: "/",
};

/** The modifiers held during a key event. */
export interface KeyboardModifiers {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

/**
 * Return the canonical key of a physical key event, from the DOM `code`
 * value and the held modifiers, or undefined for a modifier or another key
 * that the key syntax has no name for. The `code` value does not depend on
 * the keyboard layout, so `Shift+1` stays `Shift+1`.
 */
export function keyboardKeyFromCode(
  code: string,
  modifiers: KeyboardModifiers,
): string | undefined {
  const match = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(code);
  const name = match
    ? (match[1] ?? match[2] ?? match[3])
    : (CODE_NAMES[code] ?? (/^[A-Z][A-Za-z0-9]+$/.test(code) ? code : ""));
  if (!name) return undefined;
  const held = MODIFIERS.filter(
    (modifier) =>
      modifiers[modifier.toLowerCase() as keyof KeyboardModifiers] === true,
  );
  return normalizeKeyboardKey([...held, name].join("+"));
}
