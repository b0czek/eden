import type {
  SettingsPanelCollectionItem,
  SettingsPanelCollectionNode,
  SettingsPanelLocalizedText,
} from "@edenapp/types";
import { type Accessor, createMemo, For, Show } from "solid-js";
import { t } from "../../i18n";
import type { PanelAction } from "../../types";
import DisabledReason from "./DisabledReason";
import ResolvedNode from "./ResolvedNode";
import { badgeClass, localized } from "./utils";

interface CollectionNodeProps {
  node: SettingsPanelCollectionNode;
  path: string;
  busyActions: Accessor<Set<string>>;
  onAction: PanelAction;
}

/**
 * The distinct reasons why an item and its controls are disabled, keyed by
 * their text, with the ID of the element that shows each one.
 */
const itemReasons = (item: SettingsPanelCollectionItem, path: string) => {
  const shown = new Map<string, string>();
  const add = (reason: SettingsPanelLocalizedText | undefined) => {
    if (reason === undefined) return;
    const text = localized(reason);
    if (!shown.has(text))
      shown.set(text, `${path}-disabled-reason-${shown.size}`);
  };
  if (item.disabled) add(item.disabledReason);
  for (const node of item.nodes)
    if ("disabled" in node && node.disabled) add(node.disabledReason);
  return shown;
};

export default function CollectionNode(props: CollectionNodeProps) {
  return (
    <div class="settings-collection">
      <div class="setting-info">
        <h4 class="setting-label">{localized(props.node.label)}</h4>
        <Show when={props.node.description}>
          {(value) => <p class="setting-description">{localized(value())}</p>}
        </Show>
      </div>
      <Show
        when={props.node.items.length}
        fallback={
          <p class="settings-collection-empty">
            {localized(props.node.emptyLabel) || t("settings.emptyPanel")}
          </p>
        }
      >
        <For each={props.node.items}>
          {(item) => {
            const itemPath = () => `${props.path}/item:${item.id}`;
            const reasons = createMemo(() => itemReasons(item, itemPath()));
            const reasonId = (reason?: SettingsPanelLocalizedText) =>
              reason === undefined
                ? undefined
                : reasons().get(localized(reason));
            return (
              <div class="settings-collection-item">
                <div class="setting-info">
                  <div class="settings-collection-heading">
                    <h4 class="setting-label">{localized(item.title)}</h4>
                    <Show when={item.badge}>
                      {(value) => (
                        <span class={`eden-badge${badgeClass(value().tone)}`}>
                          {localized(value().label)}
                        </span>
                      )}
                    </Show>
                  </div>
                  <Show when={item.description}>
                    {(value) => (
                      <p class="setting-description">{localized(value())}</p>
                    )}
                  </Show>
                  <Show when={item.detail}>
                    {(value) => (
                      <p class="eden-text-sm eden-text-muted">
                        {localized(value())}
                      </p>
                    )}
                  </Show>
                  <For each={[...reasons()]}>
                    {([text, id]) => <DisabledReason id={id} reason={text} />}
                  </For>
                </div>
                <div class="settings-collection-actions">
                  <For each={item.nodes}>
                    {(node) => (
                      <div class="settings-row-node">
                        <ResolvedNode
                          node={node}
                          path={`${itemPath()}/node:${node.id}`}
                          inheritedDisabled={item.disabled}
                          inheritedReasonId={reasonId(
                            item.disabled ? item.disabledReason : undefined,
                          )}
                          ownReasonId={reasonId(
                            "disabled" in node && node.disabled
                              ? node.disabledReason
                              : undefined,
                          )}
                          busyActions={props.busyActions}
                          onAction={props.onAction}
                        />
                      </div>
                    )}
                  </For>
                </div>
              </div>
            );
          }}
        </For>
      </Show>
    </div>
  );
}
