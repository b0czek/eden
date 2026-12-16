import { isReservedKeyboardKey, normalizeKeyboardKey } from "./keyboard-keys";

describe("keyboard keys", () => {
  it("writes one canonical form for each key", () => {
    expect(normalizeKeyboardKey("shift+ctrl+r")).toBe("Ctrl+Shift+R");
    expect(normalizeKeyboardKey(" Cmd + Option + esc ")).toBe(
      "Alt+Meta+Escape",
    );
    expect(normalizeKeyboardKey("control+pgdn")).toBe("Ctrl+PageDown");
    expect(normalizeKeyboardKey("f12")).toBe("F12");
    expect(normalizeKeyboardKey("Ctrl+/")).toBe("Ctrl+/");
  });

  it("rejects text that is not one key", () => {
    for (const text of ["", "Ctrl", "Ctrl+", "Ctrl+Ctrl+R", "F25", "Hyper+R"]) {
      expect(normalizeKeyboardKey(text)).toBeUndefined();
    }
  });

  it("reserves text entry, navigation, and editing keys", () => {
    for (const key of [
      "A",
      "Shift+A",
      "Space",
      "Shift+/",
      "Tab",
      "Shift+Tab",
      "Enter",
      "Escape",
      "ArrowLeft",
      "Ctrl+C",
      "Meta+V",
      "Ctrl+Shift+Z",
      "Shift+Insert",
      "Ctrl+Shift+D",
    ]) {
      expect(isReservedKeyboardKey(key)).toBe(true);
    }
    for (const key of ["Ctrl+R", "Alt+A", "F5", "Ctrl+Enter", "Ctrl+Tab"]) {
      expect(isReservedKeyboardKey(key)).toBe(false);
    }
    expect(isReservedKeyboardKey("F5", new Set(["F5"]))).toBe(true);
  });
});
