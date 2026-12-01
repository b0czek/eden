import * as eden from "@edenapp/client";
import type {
  SettingsPanelActionInvocation,
  SettingsPanelActionResponse,
} from "@edenapp/types";
import { createSignal } from "solid-js";
import { unwrap } from "solid-js/store";

const none: ReadonlySet<string> = new Set();

/**
 * The actions the Settings app is running, per panel. An action belongs to its
 * panel, not to the visit that started it: it stays busy while the operator
 * looks at another panel and comes back, and `settle` hands its result to
 * whichever visit of the panel is current when it ends.
 */
export interface PanelActions {
  /** The instance paths of the panel's running actions. */
  busy(panelId: string | null): ReadonlySet<string>;
  run(
    panelId: string,
    instancePath: string,
    actionId: string,
    invocation: SettingsPanelActionInvocation | undefined,
    settle: (result: SettingsPanelActionResponse) => Promise<void>,
  ): Promise<SettingsPanelActionResponse>;
}

export function createPanelActions(): PanelActions {
  const [running, setRunning] = createSignal<
    ReadonlyMap<string, ReadonlySet<string>>
  >(new Map());

  const update = (
    panelId: string,
    change: (paths: Set<string>) => void,
  ): void => {
    setRunning((current) => {
      const paths = new Set(current.get(panelId) ?? none);
      change(paths);
      const next = new Map(current);
      if (paths.size) next.set(panelId, paths);
      else next.delete(panelId);
      return next;
    });
  };

  return {
    busy: (panelId) => (panelId ? (running().get(panelId) ?? none) : none),
    async run(panelId, instancePath, actionId, invocation, settle) {
      update(panelId, (paths) => paths.add(instancePath));
      let result: SettingsPanelActionResponse;
      try {
        result = await eden.settings.action(panelId, actionId, {
          invocation: unwrap(invocation),
        });
      } catch {
        result = {
          success: false,
          error: {
            code: "action_failed",
            message: "The settings operation failed.",
          },
        };
      }
      try {
        // The action stays busy until its panel shows the state after it.
        await settle(result);
      } finally {
        update(panelId, (paths) => paths.delete(instancePath));
      }
      return result;
    },
  };
}
