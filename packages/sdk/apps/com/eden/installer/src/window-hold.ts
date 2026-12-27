import * as eden from "@edenapp/client";
import { createSignal } from "solid-js";

/**
 * Keeps the app alive while Eden installs. The installation does not stop with
 * the window, and only a live app can tell its result. So during the work,
 * closing the window hides it, and the app exits when the work ends.
 */
export function createWindowHold() {
  const [closeRequested, setCloseRequested] = createSignal(false);

  async function close() {
    setCloseRequested(true);
    await eden.view.setVisibility(false);
  }

  /** Eden shows the window again when the user opens another file. */
  const reopened = () => setCloseRequested(false);

  async function during<T>(work: () => Promise<T>): Promise<T> {
    const frame = window.edenFrame;
    const exit = frame?.close;
    if (frame) frame.close = close;
    try {
      return await work();
    } finally {
      if (frame && exit) frame.close = exit;
    }
  }

  return { during, close, reopened, closeRequested };
}
