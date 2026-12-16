import { keyboardKeyFromCode } from "@edenapp/genesis";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { KeyboardInputPort } from "../../platform/ports/types";
import { SessionContext } from "../session/context";
import { ShortcutCapture } from "../shortcuts/capture";
import { ShortcutDispatcher } from "../shortcuts/dispatcher";
import { ShortcutResolver } from "../shortcuts/resolver";
import { KEYBOARD_SOURCE } from "../shortcuts/triggers";

/**
 * The built-in keyboard source. Eden takes a key from the page only when the
 * key runs an action; every other key goes to the focused app. Reserved keys
 * never resolve, so they always reach the app.
 */
export const KeyboardSourceLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const port = yield* KeyboardInputPort;
    const resolver = yield* ShortcutResolver;
    const dispatcher = yield* ShortcutDispatcher;
    const session = yield* SessionContext;
    const capture = yield* ShortcutCapture;
    /** Physical keys that pressed an action: DOM code → canonical key. */
    const down = new Map<string, string>();
    /** Physical keys whose press went to a capture. */
    const captured = new Set<string>();

    dispatcher.dispatch(resolver.registerSource(KEYBOARD_SOURCE));
    const stop = port.listen({
      key(input) {
        const held = down.get(input.code);
        if (input.type === "up") {
          if (captured.delete(input.code)) return true;
          if (held === undefined) return false;
          // The release goes to the press, also when the modifiers changed.
          down.delete(input.code);
          dispatcher.dispatch(resolver.release(KEYBOARD_SOURCE, held));
          return true;
        }
        if (input.repeat) return held !== undefined || captured.has(input.code);
        // With no user session, no action can run, so the key goes to the page.
        if (!session.getCurrentUser()) return false;
        const key = keyboardKeyFromCode(input.code, input);
        if (key === undefined) return false;
        // A key that is down again without a release ends its earlier press
        // first, also when a capture takes the new press.
        if (held !== undefined) {
          down.delete(input.code);
          dispatcher.dispatch(resolver.release(KEYBOARD_SOURCE, held));
        }
        if (capture.offer({ source: KEYBOARD_SOURCE, key })) {
          captured.add(input.code);
          return true;
        }
        const signals = resolver.press(KEYBOARD_SOURCE, key);
        dispatcher.dispatch(signals);
        if (!signals.some((signal) => signal.type === "pressed")) return false;
        down.set(input.code, key);
        return true;
      },
      focusLost() {
        down.clear();
        captured.clear();
        dispatcher.dispatch(resolver.releaseAll(KEYBOARD_SOURCE));
      },
    });
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        stop();
        down.clear();
        dispatcher.dispatch(resolver.unregisterSource(KEYBOARD_SOURCE));
      }),
    );
  }),
);
