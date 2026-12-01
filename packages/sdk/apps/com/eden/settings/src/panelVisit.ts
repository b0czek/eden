import * as eden from "@edenapp/client";
import type {
  SettingsPanelActionResponse,
  SettingsPanelError,
} from "@edenapp/types";
import { type Accessor, batch, createSignal, onCleanup } from "solid-js";
import { unwrap } from "solid-js/store";
import { coalesce } from "./coalesce";
import type { LoadedPanel, PanelAction } from "./types";

/**
 * One look at one selected panel. It owns the panel snapshot, its load
 * failure, its action failure, and its running actions. It ends with the
 * reactive scope that created it; work that settles later changes nothing.
 */
export interface PanelVisit {
  readonly panelId: string;
  panel: Accessor<LoadedPanel | null>;
  error: Accessor<SettingsPanelError | null>;
  loading: Accessor<boolean>;
  actionError: Accessor<SettingsPanelError | null>;
  busyActions: Accessor<Set<string>>;
  /** Reads the panel again. Concurrent calls share one queued read. */
  reload: () => Promise<void>;
  /** Clears the load failure and reads the panel again. */
  retry: () => Promise<void>;
  runAction: PanelAction;
}

export function createPanelVisit(panelId: string): PanelVisit {
  const [panel, setPanel] = createSignal<LoadedPanel | null>(null);
  const [error, setError] = createSignal<SettingsPanelError | null>(null);
  const [actionError, setActionError] = createSignal<SettingsPanelError | null>(
    null,
  );
  const [busyActions, setBusyActions] = createSignal<Set<string>>(new Set());
  let ended = false;
  onCleanup(() => {
    ended = true;
  });

  const reload = coalesce(async () => {
    if (ended) return;
    let result: { panel: LoadedPanel } | { error: SettingsPanelError };
    try {
      const response = await eden.settings.panel(panelId);
      result =
        response.panel && !response.error
          ? { panel: response.panel }
          : {
              error: response.error ?? {
                code: "load_failed",
                message: "The settings panel returned an incomplete response.",
              },
            };
    } catch {
      result = {
        error: {
          code: "load_failed",
          message: "The settings panel could not be loaded.",
        },
      };
    }
    if (ended) return;
    batch(() => {
      setPanel("panel" in result ? result.panel : null);
      setError("error" in result ? result.error : null);
    });
  });

  const retry = () => {
    setError(null);
    return reload();
  };

  const runAction: PanelAction = async (instancePath, actionId, invocation) => {
    setBusyActions((current) => new Set(current).add(instancePath));
    setActionError(null);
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
    if (!ended) setActionError(result.error ?? null);
    // An action is never retried. State is always read again because the
    // operation may have completed before its response failed.
    await reload();
    setBusyActions((current) => {
      const next = new Set(current);
      next.delete(instancePath);
      return next;
    });
    return result;
  };

  void reload();

  return {
    panelId,
    panel,
    error,
    loading: () => panel() === null && error() === null,
    actionError,
    busyActions,
    reload,
    retry,
    runAction,
  };
}
