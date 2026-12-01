import * as eden from "@edenapp/client";
import type {
  EventData,
  SettingsPanelError,
  SettingsPanelSummary,
} from "@edenapp/types";
import type { Component } from "solid-js";
import {
  batch,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  untrack,
} from "solid-js";
import { ActionConfirmationProvider } from "./actionConfirmation";
import { coalesce } from "./coalesce";
import SettingsContent from "./components/SettingsContent";
import SettingsSidebar from "./components/SettingsSidebar";
import { initLocale } from "./i18n";
import { createPanelActions } from "./panelActions";
import { createPanelVisit } from "./panelVisit";
import type { PanelAction } from "./types";
import "./App.css";

const App: Component = () => {
  const [catalog, setCatalog] = createSignal<SettingsPanelSummary[]>([]);
  const [selectedPanelId, setSelectedPanelId] = createSignal<string | null>(
    null,
  );
  const [loadingCatalog, setLoadingCatalog] = createSignal(true);
  const [catalogError, setCatalogError] =
    createSignal<SettingsPanelError | null>(null);
  const [brandName, setBrandName] = createSignal("Eden");
  const visit = createMemo(() => {
    const panelId = selectedPanelId();
    return panelId ? untrack(() => createPanelVisit(panelId)) : null;
  });
  const actions = createPanelActions();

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
      batch(() => {
        setCatalog(panels);
        setCatalogError(null);
        const selected = selectedPanelId();
        if (selected && !panels.some((panel) => panel.id === selected))
          setSelectedPanelId(null);
      });
    } catch {
      batch(() => {
        setCatalog([]);
        setSelectedPanelId(null);
        setCatalogError({
          code: "load_failed",
          message: "The settings catalog could not be loaded.",
        });
      });
    } finally {
      setLoadingCatalog(false);
    }
  });

  const refresh = async (change?: EventData<"settings/panels-changed">) => {
    if (change?.reason === "state") {
      const current = visit();
      if (current && (!change.panelId || change.panelId === current.panelId))
        await current.reload();
      return;
    }
    await loadCatalog();
    await visit()?.reload();
  };

  onMount(async () => {
    await initLocale();
    await Promise.all([loadBranding(), loadCatalog()]);
    await eden.settings.subscribe("panels-changed", refresh);
  });
  onCleanup(() => {
    void eden.settings.unsubscribe("panels-changed", refresh);
  });

  const runAction: PanelAction = async (
    instancePath,
    actionId,
    invocation,
    display,
  ) => {
    const current = visit();
    if (current) {
      const { panelId } = current;
      current.beginAction();
      return actions.run(
        panelId,
        instancePath,
        actionId,
        invocation,
        async (result) => {
          const latest = visit();
          if (latest?.panelId === panelId)
            await latest.settleAction(result, display);
        },
      );
    }
    return {
      success: false,
      error: {
        code: "not_found",
        message: "No settings panel is selected.",
      },
    };
  };

  const retry = async () => {
    if (catalogError()) await loadCatalog();
    else await visit()?.retry();
  };

  return (
    <ActionConfirmationProvider>
      <div class="settings-app">
        <SettingsSidebar
          brandName={brandName}
          panels={catalog}
          selectedPanelId={selectedPanelId}
          onSelect={setSelectedPanelId}
        />
        <SettingsContent
          loading={() => loadingCatalog() || visit()?.loading() === true}
          panels={catalog}
          selectedPanelId={selectedPanelId}
          loadedPanel={() => visit()?.panel() ?? null}
          panelError={() => catalogError() ?? visit()?.error() ?? null}
          operationError={() => visit()?.actionError() ?? null}
          busyActions={() => actions.busy(selectedPanelId())}
          onAction={runAction}
          onSelect={setSelectedPanelId}
          onRetry={retry}
        />
      </div>
    </ActionConfirmationProvider>
  );
};

export default App;
