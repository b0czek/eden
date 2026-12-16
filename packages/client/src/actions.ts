import type { EventData } from "@edenapp/types";
import { action as commands } from "./commands.generated.js";

export interface ActionHandlers {
  /** The user pressed a trigger of the action. */
  pressed: () => void;
  /** The trigger was released. Each delivered press gets one release. */
  released?: () => void;
}

/**
 * Run handlers when the user presses one of the app's manifest actions.
 * Use the manifest action ID. Resolves to a function that stops the handlers.
 * Eden also stops them when the app stops.
 */
async function handle(
  id: string,
  handlers: ActionHandlers,
): Promise<() => Promise<void>> {
  const onPressed = (data: EventData<"action/pressed">) => {
    if (data.id === id) handlers.pressed();
  };
  const onReleased = (data: EventData<"action/released">) => {
    if (data.id === id) handlers.released?.();
  };
  const stopListening = () => {
    commands.unsubscribe("pressed", onPressed);
    commands.unsubscribe("released", onReleased);
  };
  // Listen first, so that no press arrives before the listeners.
  try {
    await commands.subscribe("pressed", onPressed);
    await commands.subscribe("released", onReleased);
    await commands.register(id);
  } catch (error) {
    stopListening();
    throw error;
  }
  let active = true;
  return async () => {
    if (!active) return;
    active = false;
    stopListening();
    await commands.unregister(id);
  };
}

export const action = { ...commands, handle };
