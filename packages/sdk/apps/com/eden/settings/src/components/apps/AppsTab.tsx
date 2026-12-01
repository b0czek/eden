import * as eden from "@edenapp/client";
import type {
  RuntimeAppManifest,
  RuntimeDlcManifest,
  SettingsPanelAppsSnapshot,
  SettingsPanelValue,
} from "@edenapp/types";
import { FiChevronRight, FiCpu, FiPackage } from "solid-icons/fi";
import type { Accessor, Component } from "solid-js";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  type Confirmation,
  ConfirmationHost,
  useConfirm,
} from "../../confirmation";
import { getLocalizedValue, locale, t } from "../../i18n";
import type { PanelAction } from "../../types";
import AppDetail from "./AppDetail";
import DlcDetail from "./DlcDetail";
import "./AppsTab.css";

interface AppPanelItem {
  manifest: RuntimeAppManifest;
  icon?: string;
  hotReload: boolean;
  autostart: boolean;
}

interface DlcPanelItem {
  manifest: RuntimeDlcManifest;
  icon?: string;
}

interface AppsPanelData {
  apps: AppPanelItem[];
  dlcs: DlcPanelItem[];
  development: boolean;
}

type Selection = { kind: "app" | "dlc"; id: string };

const AppsTab: Component<{
  panel: SettingsPanelAppsSnapshot;
  busyActions: Accessor<Set<string>>;
  onAction: PanelAction;
}> = (props) => {
  const [selection, setSelection] = createSignal<Selection | null>(null);
  const [sizes, setSizes] = createSignal<Record<string, number | undefined>>(
    {},
  );
  const [sizeLoading, setSizeLoading] = createSignal<Record<string, boolean>>(
    {},
  );
  const loadedSizes = new Set<string>();
  const data = () => props.panel.data as unknown as AppsPanelData;
  const apps = createMemo(() =>
    [...(data()?.apps ?? [])].sort((a, b) =>
      getLocalizedValue(a.manifest.name, locale()).localeCompare(
        getLocalizedValue(b.manifest.name, locale()),
      ),
    ),
  );
  const dlcs = createMemo(() =>
    [...(data()?.dlcs ?? [])].sort((a, b) =>
      getLocalizedValue(a.manifest.name, locale()).localeCompare(
        getLocalizedValue(b.manifest.name, locale()),
      ),
    ),
  );
  const selectedApp = createMemo(() => {
    const selected = selection();
    return selected?.kind === "app"
      ? (data().apps.find((item) => item.manifest.id === selected.id) ?? null)
      : null;
  });
  const selectedDlc = createMemo(() => {
    const selected = selection();
    return selected?.kind === "dlc"
      ? (data().dlcs.find((item) => item.manifest.id === selected.id) ?? null)
      : null;
  });
  const run = (actionId: string, params: Record<string, unknown>) =>
    props.onAction(`apps/${actionId}`, actionId, {
      params: params as Record<string, SettingsPanelValue>,
    });
  const sizeKey = (selected: Selection) => `${selected.kind}:${selected.id}`;
  const loadSize = async (selected: Selection) => {
    const key = sizeKey(selected);
    if (loadedSizes.has(key) || sizeLoading()[key]) return;
    setSizeLoading((current) => ({ ...current, [key]: true }));
    try {
      const result = await eden.package.getSize(selected.id);
      setSizes((current) => ({ ...current, [key]: result.size }));
    } finally {
      loadedSizes.add(key);
      setSizeLoading((current) => ({ ...current, [key]: false }));
    }
  };
  createEffect(() => {
    const selected = selection();
    if (selected) void loadSize(selected);
  });
  /**
   * Call in a detail view. The returned function asks to uninstall a package
   * and then uninstalls it. The question closes with the detail view.
   */
  const useUninstall = () => {
    const confirm = useConfirm();
    return async (packageId: string, confirmation: Confirmation) => {
      if (!(await confirm(confirmation))) return;
      const result = await run("uninstall-package", { packageId });
      if (result.success) setSelection(null);
    };
  };
  const hostName = (hostId: string) => {
    const host = data().apps.find((item) => item.manifest.id === hostId);
    return host ? getLocalizedValue(host.manifest.name, locale()) : hostId;
  };

  return (
    <ConfirmationHost>
      <div class="apps-management eden-flex-col">
        <Show when={!selection()}>
          <div class="eden-list">
            <For each={apps()}>
              {(item) => (
                <button
                  type="button"
                  class="eden-list-item eden-list-item-interactive"
                  onClick={() =>
                    setSelection({ kind: "app", id: item.manifest.id })
                  }
                >
                  <div class="eden-list-item-icon">
                    <Show
                      when={item.icon}
                      fallback={
                        <div class="eden-avatar eden-avatar-md">
                          {item.manifest.isPrebuilt ? <FiCpu /> : <FiPackage />}
                        </div>
                      }
                    >
                      <img class="app-list-icon-img" src={item.icon} alt="" />
                    </Show>
                  </div>
                  <div class="eden-list-item-content">
                    <div class="eden-list-item-title">
                      {getLocalizedValue(item.manifest.name, locale())}
                    </div>
                    <div class="eden-list-item-description">
                      v{item.manifest.version}
                    </div>
                  </div>
                  <Show when={item.manifest.isPrebuilt}>
                    <span class="eden-badge eden-badge-info eden-badge-sm">
                      {t("settings.apps.builtin")}
                    </span>
                  </Show>
                  <FiChevronRight class="eden-list-item-meta" />
                </button>
              )}
            </For>
            <For each={dlcs()}>
              {(item) => (
                <button
                  type="button"
                  class="eden-list-item eden-list-item-interactive"
                  onClick={() =>
                    setSelection({ kind: "dlc", id: item.manifest.id })
                  }
                >
                  <div class="eden-list-item-icon">
                    <Show when={item.icon} fallback={<FiPackage />}>
                      <img class="app-list-icon-img" src={item.icon} alt="" />
                    </Show>
                  </div>
                  <div class="eden-list-item-content">
                    <div class="eden-list-item-title">
                      {getLocalizedValue(item.manifest.name, locale())}
                    </div>
                    <div class="eden-list-item-description">
                      {t("settings.apps.host")}:{" "}
                      {hostName(item.manifest.hostAppId)}
                    </div>
                  </div>
                  <span class="eden-badge eden-badge-primary eden-badge-sm">
                    {t("settings.apps.dlc")}
                  </span>
                  <FiChevronRight class="eden-list-item-meta" />
                </button>
              )}
            </For>
          </div>
        </Show>

        {/* Keyed by package ID: a refresh replaces the item objects but keeps
          the detail view, and with it an open uninstall question. */}
        <Show when={selectedApp()?.manifest.id} keyed>
          {(appId) => {
            const key = `app:${appId}`;
            const item = () => selectedApp() as AppPanelItem;
            const uninstall = useUninstall();
            const children = () =>
              data().dlcs.filter((dlc) => dlc.manifest.hostAppId === appId);
            return (
              <AppDetail
                app={item().manifest}
                appIcon={item().icon}
                autostart={item().autostart}
                hotReload={item().hotReload}
                devMode={data().development}
                sizeLoading={sizeLoading()[key] ?? false}
                size={sizes()[key]}
                uninstalling={props.busyActions().has("apps/uninstall-package")}
                onBack={() => setSelection(null)}
                onAutostartToggle={(enabled) =>
                  void props.onAction("apps/set-autostart", "set-autostart", {
                    params: { appId },
                    value: enabled,
                  })
                }
                onHotReloadToggle={() =>
                  void run("toggle-hot-reload", { appId })
                }
                onUninstall={(event) => {
                  event.stopPropagation();
                  const childNames = children().map((dlc) =>
                    getLocalizedValue(dlc.manifest.name, locale()),
                  );
                  void uninstall(appId, {
                    title: t("settings.apps.uninstallApp"),
                    confirmLabel: t("settings.apps.uninstallApp"),
                    tone: "danger",
                    message: childNames.length ? (
                      <>
                        <p>{t("settings.apps.uninstallCascade")}</p>
                        <ul>
                          <For each={childNames}>
                            {(name) => <li>{name}</li>}
                          </For>
                        </ul>
                      </>
                    ) : (
                      t("settings.apps.uninstallConfirm")
                    ),
                  });
                }}
              />
            );
          }}
        </Show>

        <Show when={selectedDlc()?.manifest.id} keyed>
          {(dlcId) => {
            const key = `dlc:${dlcId}`;
            const item = () => selectedDlc() as DlcPanelItem;
            const uninstall = useUninstall();
            return (
              <DlcDetail
                dlc={item().manifest}
                icon={item().icon}
                hostName={hostName(item().manifest.hostAppId)}
                size={sizes()[key]}
                sizeLoading={sizeLoading()[key] ?? false}
                uninstalling={props.busyActions().has("apps/uninstall-package")}
                onBack={() => setSelection(null)}
                onUninstall={() =>
                  void uninstall(dlcId, {
                    title: t("settings.apps.uninstallDlc"),
                    confirmLabel: t("settings.apps.uninstallDlc"),
                    tone: "danger",
                    message: t("settings.apps.uninstallDlcConfirm"),
                  })
                }
              />
            );
          }}
        </Show>
      </div>
    </ConfirmationHost>
  );
};

export default AppsTab;
