import * as eden from "@edenapp/client";
import type {
  SettingsPanelActionResponse,
  SettingsPanelError,
} from "@edenapp/types";
import { type Accessor, batch, createSignal, onCleanup } from "solid-js";
import { type FailureDisplay, panelShowsFailure } from "./actionFailure";
import { coalesce } from "./coalesce";
import type { LoadedPanel } from "./types";

/**
 * One look at one selected panel. It owns the panel snapshot, its load
 * failure and its action failure. It ends with the reactive scope that created
 * it; work that settles later changes nothing. Running actions belong to the
 * panel, not the visit (see `panelActions.ts`).
 */
export interface PanelVisit {
  readonly panelId: string;
  panel: Accessor<LoadedPanel | null>;
  error: Accessor<SettingsPanelError | null>;
  loading: Accessor<boolean>;
  actionError: Accessor<SettingsPanelError | null>;
  /** Reads the panel again. Concurrent calls share one queued read. */
  reload: () => Promise<void>;
  /** Clears the load failure and reads the panel again. */
  retry: () => Promise<void>;
  /** An action of this panel starts: its previous failure no longer applies. */
  beginAction: () => void;
  /**
   * An action of this panel ended. A failure is shown until the next action
   * starts or the visit ends; a success leaves other failures in place. The
   * panel is read again either way, because the operation may have completed
   * before its response failed.
   */
  settleAction: (
    result: SettingsPanelActionResponse,
    display?: FailureDisplay,
  ) => Promise<void>;
}

export function createPanelVisit(panelId: string): PanelVisit {
  const [panel, setPanel] = createSignal<LoadedPanel | null>(null);
  const [error, setError] = createSignal<SettingsPanelError | null>(null);
  const [actionError, setActionError] = createSignal<SettingsPanelError | null>(
    null,
  );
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

  const beginAction = () => {
    if (!ended) setActionError(null);
  };

  const settleAction = async (
    result: SettingsPanelActionResponse,
    display?: FailureDisplay,
  ) => {
    if (ended) return;
    await reload();
    // After the reload, so that a node the reload removed counts as gone.
    if (!ended && result.error && panelShowsFailure(result.error, display))
      setActionError(result.error);
  };

  void reload();

  return {
    panelId,
    panel,
    error,
    loading: () => panel() === null && error() === null,
    actionError,
    reload,
    retry,
    beginAction,
    settleAction,
  };
}
