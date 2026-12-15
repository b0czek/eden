import * as eden from "@edenapp/client";
import type {
  EventData,
  SettingsPanelActionInvocation,
  SettingsPanelActionResponse,
  SettingsPanelError,
  SettingsPanelResponse,
  SettingsPanelSummary,
} from "@edenapp/types";
import type { Component } from "solid-js";
import { createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { unwrap } from "solid-js/store";
import { coalesce } from "./coalesce";
import SettingsContent from "./components/SettingsContent";
import SettingsSidebar from "./components/SettingsSidebar";
import { initLocale } from "./i18n";
import { en } from "./locales/en";
import { pl } from "./locales/pl";
import type { LoadedPanel } from "./types";
import "./App.css";

const App: Component = () => {
  const [catalog, setCatalog] = createSignal<SettingsPanelSummary[]>([]);
  const [selectedPanelId, setSelectedPanelId] = createSignal<string | null>(
    null,
  );
  const [loadedPanel, setLoadedPanel] = createSignal<LoadedPanel | null>(null);
  const [loadingCatalog, setLoadingCatalog] = createSignal(true);
  const [loadingPanelIds, setLoadingPanelIds] = createSignal<
    ReadonlySet<string>
  >(new Set());
  const [panelError, setPanelError] = createSignal<SettingsPanelError | null>(
    null,
  );
  // Action failures of the current visit of the selected panel, by instance
  // path. Each action replaces or clears only its own failure.
  const [actionFailures, setActionFailures] = createSignal<
    ReadonlyMap<string, SettingsPanelError>
  >(new Map());
  // Failures of actions that ended while their panel was not selected. The
  // next visit of the panel shows them.
  const failuresWhileAway = new Map<string, Map<string, SettingsPanelError>>();
  // The instance paths of running actions, per panel. An action belongs to
  // its panel, so only that panel shows it as busy, on every visit until it ends.
  const [runningActions, setRunningActions] = createSignal<
    ReadonlyMap<string, Set<string>>
  >(new Map());
  const [brandName, setBrandName] = createSignal("Eden");

  const loadBranding = async () => {
    try {
      const branding = await eden.system.branding();
      setBrandName(branding.name);
    } catch {
      // The product name fallback remains usable.
    }
  };

  const loadCatalog = coalesce(async () => {
    try {
      const { panels } = await eden.settings.panels();
      setCatalog(panels);
      const selected = selectedPanelId();
      if (selected && !panels.some((panel) => panel.id === selected)) {
        setSelectedPanelId(null);
        setLoadedPanel(null);
        setPanelError(null);
      }
    } catch {
      setCatalog([]);
      setSelectedPanelId(null);
      setLoadedPanel(null);
      setPanelError({
        code: "load_failed",
        message: "The settings catalog could not be loaded.",
      });
    } finally {
      setLoadingCatalog(false);
    }
  });

  // Each panel has its own read queue and loading flag, so a slow read of one
  // panel does not delay reads of another.
  const panelReaders = new Map<string, () => Promise<void>>();
  const panelLoadingRequests = new Set<string>();
  const setPanelLoading = (panelId: string, loading: boolean) =>
    setLoadingPanelIds((current) => {
      if (current.has(panelId) === loading) return current;
      const next = new Set(current);
      if (loading) next.add(panelId);
      else next.delete(panelId);
      return next;
    });
  const loadingPanel = () => {
    const panelId = selectedPanelId();
    return panelId !== null && loadingPanelIds().has(panelId);
  };

  const readPanel = async (panelId: string) => {
    const showLoading = panelLoadingRequests.delete(panelId);
    try {
      if (selectedPanelId() !== panelId) return;
      setPanelError(null);
      const response: SettingsPanelResponse =
        await eden.settings.panel(panelId);
      if (selectedPanelId() !== panelId) return;
      if (response.error || !response.panel) {
        setLoadedPanel(null);
        setPanelError(
          response.error ?? {
            code: "load_failed",
            message: "The settings panel returned an incomplete response.",
          },
        );
        return;
      }
      setLoadedPanel(response.panel);
    } catch {
      if (selectedPanelId() !== panelId) return;
      setLoadedPanel(null);
      setPanelError({
        code: "load_failed",
        message: "The settings panel could not be loaded.",
      });
    } finally {
      if (showLoading && !panelLoadingRequests.has(panelId)) {
        setPanelLoading(panelId, false);
      }
    }
  };

  const loadPanel = (panelId: string, showLoading = true) => {
    if (showLoading) {
      panelLoadingRequests.add(panelId);
      setPanelLoading(panelId, true);
    }
    let reader = panelReaders.get(panelId);
    if (!reader) {
      reader = coalesce(() => readPanel(panelId));
      panelReaders.set(panelId, reader);
    }
    return reader();
  };

  const loadSelectedPanel = async (showLoading = true) => {
    const panelId = selectedPanelId();
    if (!panelId) {
      setLoadedPanel(null);
      return;
    }
    await loadPanel(panelId, showLoading);
  };

  const refresh = async (change?: EventData<"settings/panels-changed">) => {
    if (change?.reason === "state") {
      if (!change.panelId || change.panelId === selectedPanelId()) {
        await loadSelectedPanel(false);
      }
      return;
    }
    await loadCatalog();
    if (selectedPanelId()) await loadSelectedPanel();
  };

  // The host can ask for a panel at launch or while Settings runs.
  const showRequestedPanel = ({ panelId }: { panelId: string }) =>
    setSelectedPanelId(panelId);
  const launchArgs = window.edenAPI.getLaunchArgs();
  const panelArg = launchArgs.indexOf("--panel");
  if (panelArg >= 0 && launchArgs[panelArg + 1])
    setSelectedPanelId(launchArgs[panelArg + 1]);

  onMount(async () => {
    await initLocale();
    await Promise.all([loadBranding(), loadCatalog()]);
    await eden.settings.subscribe("panels-changed", refresh);
    await eden.settings.subscribe("panel-requested", showRequestedPanel);
  });
  onCleanup(() => {
    void eden.settings.unsubscribe("panels-changed", refresh);
    void eden.settings.unsubscribe("panel-requested", showRequestedPanel);
  });

  createEffect(() => {
    selectedPanelId();
    void loadSelectedPanel();
  });

  // Each selection starts a new visit of the panel.
  createEffect(
    on(selectedPanelId, (panelId) => {
      const waiting = panelId ? failuresWhileAway.get(panelId) : undefined;
      if (panelId) failuresWhileAway.delete(panelId);
      setActionFailures(waiting ?? new Map());
    }),
  );

  const setActionFailure = (
    panelId: string,
    instancePath: string,
    error: SettingsPanelError | undefined,
  ) => {
    if (selectedPanelId() !== panelId) {
      if (!error) return;
      const waiting = failuresWhileAway.get(panelId) ?? new Map();
      waiting.delete(instancePath);
      failuresWhileAway.set(panelId, waiting.set(instancePath, error));
      return;
    }
    setActionFailures((current) => {
      const next = new Map(current);
      next.delete(instancePath);
      if (error) next.set(instancePath, error);
      return next;
    });
  };
  // The notice shows the most recent failure that still applies.
  const operationError = () => [...actionFailures().values()].at(-1) ?? null;

  const setActionRunning = (
    panelId: string,
    instancePath: string,
    running: boolean,
  ) =>
    setRunningActions((current) => {
      const paths = new Set(current.get(panelId));
      if (running) paths.add(instancePath);
      else paths.delete(instancePath);
      const next = new Map(current);
      if (paths.size > 0) next.set(panelId, paths);
      else next.delete(panelId);
      return next;
    });
  const noActions = new Set<string>();
  const busyActions = () => {
    const panelId = selectedPanelId();
    return (panelId !== null && runningActions().get(panelId)) || noActions;
  };

  const runAction = async (
    instancePath: string,
    actionId: string,
    invocation?: SettingsPanelActionInvocation,
    prepare?: () => Promise<SettingsPanelActionInvocation | null>,
  ): Promise<SettingsPanelActionResponse> => {
    const panelId = selectedPanelId();
    if (!panelId) {
      return {
        success: false,
        error: {
          code: "not_found",
          message: "No settings panel is selected.",
        },
      };
    }

    const failed: SettingsPanelActionResponse = {
      success: false,
      error: {
        code: "action_failed",
        message: {
          en: en.settings.errors.action_failed,
          pl: pl.settings.errors.action_failed,
        },
      },
    };
    setActionRunning(panelId, instancePath, true);
    if (prepare) {
      try {
        const prepared = await prepare();
        // Sending nothing keeps the control's earlier notice.
        if (!prepared) {
          setActionRunning(panelId, instancePath, false);
          return { success: false };
        }
        invocation = prepared;
      } catch {
        setActionFailure(panelId, instancePath, failed.error);
        setActionRunning(panelId, instancePath, false);
        return failed;
      }
    }
    setActionFailure(panelId, instancePath, undefined);
    let result: SettingsPanelActionResponse;
    try {
      result = await eden.settings.action(panelId, actionId, {
        invocation: unwrap(invocation),
      });
    } catch {
      result = failed;
    }
    setActionFailure(panelId, instancePath, result.error);
    try {
      // An action is never retried. State is always read again because the
      // operation may have completed before its response failed.
      await loadPanel(panelId, false);
    } finally {
      setActionRunning(panelId, instancePath, false);
    }
    return result;
  };

  return (
    <div class="settings-app">
      <SettingsSidebar
        brandName={brandName}
        panels={catalog}
        selectedPanelId={selectedPanelId}
        onSelect={setSelectedPanelId}
      />
      <SettingsContent
        loading={() => loadingCatalog() || loadingPanel()}
        panels={catalog}
        selectedPanelId={selectedPanelId}
        loadedPanel={loadedPanel}
        panelError={panelError}
        operationError={operationError}
        busyActions={busyActions}
        onAction={runAction}
        onSelect={setSelectedPanelId}
        onRetry={loadSelectedPanel}
      />
    </div>
  );
};

export default App;
