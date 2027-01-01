import type { InputSource } from "@edenapp/types";
import { FiChevronRight, FiPackage } from "solid-icons/fi";
import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { ShortcutGroup } from "./model";
import { ShortcutKey } from "./ShortcutKey";

export interface ShortcutListProps {
  groups: ShortcutGroup[];
  sources: readonly InputSource[];
  groupName: (group: ShortcutGroup) => string;
  labelOf: (actionId: string) => string;
  onOpen: (actionId: string) => void;
}

/** Every action with the keys that run it. A tap opens the action's editor. */
export default function ShortcutList(props: ShortcutListProps) {
  return (
    <For each={props.groups}>
      {(group) => {
        // A group shows icons when one of its actions has one, so its labels
        // stay aligned.
        const withIcons = () => group.rows.some((row) => row.action?.icon);
        return (
          <section class="settings-section">
            <h2 class="settings-section-title">{props.groupName(group)}</h2>
            <ul class="settings-section-card shortcut-rows">
              <For each={group.rows}>
                {(row) => (
                  <li>
                    <button
                      type="button"
                      class="shortcut-row"
                      onClick={() => props.onOpen(row.actionId)}
                    >
                      <Show when={withIcons()}>
                        <span class="shortcut-row-icon" aria-hidden="true">
                          <Show
                            when={row.action?.icon}
                            fallback={<FiPackage />}
                          >
                            {(icon) => <img src={icon()} alt="" />}
                          </Show>
                        </span>
                      </Show>
                      <span class="shortcut-row-label">
                        {props.labelOf(row.actionId)}
                      </span>
                      <span class="shortcut-row-keys">
                        <Show when={row.entry.broken}>
                          <span class="shortcut-muted">
                            {t("settings.shortcuts.missing")}
                          </span>
                        </Show>
                        <For
                          each={row.entry.bindings}
                          fallback={
                            <Show when={!row.entry.broken}>
                              <span class="shortcut-muted">
                                {t("settings.shortcuts.none")}
                              </span>
                            </Show>
                          }
                        >
                          {(binding) => (
                            <ShortcutKey
                              trigger={binding.trigger}
                              sources={props.sources}
                              offline={binding.offline}
                            />
                          )}
                        </For>
                      </span>
                      <FiChevronRight
                        class="shortcut-row-chevron"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </section>
        );
      }}
    </For>
  );
}
