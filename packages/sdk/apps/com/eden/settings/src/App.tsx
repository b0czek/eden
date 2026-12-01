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
import { createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { unwrap } from "solid-js/store";
import { coalesce } from "./coalesce";
import SettingsContent from "./components/SettingsContent";
import SettingsSidebar from "./components/SettingsSidebar";
import { initLocale } from "./i18n";
import type { LoadedPanel } from "./types";
import "./App.css";

const App: Component = () => {
  const [catalog, setCatalog] = createSignal<SettingsPanelSummary[]>([]);
  const [selectedPanelId, setSelectedPanelId] = createSignal<string | null>(
    null,
  );
  const [loadedPanel, setLoadedPanel] = createSignal<LoadedPanel | null>(null);
  const [loadingCatalog, setLoadingCatalog] = createSignal(true);
  const [loadingPanel, setLoadingPanel] = createSignal(false);
  const [panelError, setPanelError] = createSignal<SettingsPanelError | null>(
    null,
  );
  const [operationError, setOperationError] =
    createSignal<SettingsPanelError | null>(null);
  const [busyActions, setBusyActions] = createSignal<Set<string>>(new Set());
  const [brandName, setBrandName] = createSignal("Eden");
  let panelLoadingRequested = false;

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

  const readSelectedPanel = coalesce(async () => {
    const showLoading = panelLoadingRequested;
    panelLoadingRequested = false;
    const panelId = selectedPanelId();
    if (!panelId) {
      setLoadedPanel(null);
      if (showLoading && !panelLoadingRequested) setLoadingPanel(false);
      return;
    }

    setPanelError(null);
    try {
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
      if (showLoading && !panelLoadingRequested) setLoadingPanel(false);
    }
  });

  const loadSelectedPanel = (showLoading = true) => {
    if (showLoading) {
      panelLoadingRequested = true;
      setLoadingPanel(true);
    }
    return readSelectedPanel();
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

  onMount(async () => {
    await initLocale();
    await Promise.all([loadBranding(), loadCatalog()]);
    await eden.settings.subscribe("panels-changed", refresh);
  });
  onCleanup(() => {
    void eden.settings.unsubscribe("panels-changed", refresh);
  });

  createEffect(() => {
    selectedPanelId();
    void loadSelectedPanel();
  });

  const runAction = async (
    instancePath: string,
    actionId: string,
    invocation?: SettingsPanelActionInvocation,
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

    setBusyActions((current) => new Set(current).add(instancePath));
    setOperationError(null);
    let result: SettingsPanelActionResponse;
    try {
      result = await eden.settings.action(panelId, actionId, {
        invocation: unwrap(invocation),
      });
      if (result.error) setOperationError(result.error);
    } catch {
      result = {
        success: false,
        error: {
          code: "action_failed",
          message: "The settings operation failed.",
        },
      };
      setOperationError(result.error ?? null);
    } finally {
      // An action is never retried. State is always read again because the
      // operation may have completed before its response failed.
      await loadSelectedPanel(false);
      setBusyActions((current) => {
        const next = new Set(current);
        next.delete(instancePath);
        return next;
      });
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
