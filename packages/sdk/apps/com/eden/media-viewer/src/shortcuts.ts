import type { en } from "./locales/en";

type ShortcutLabel =
  `mediaViewer.shortcuts.${keyof (typeof en)["mediaViewer"]["shortcuts"]}`;

export interface ShortcutGroup {
  title: `mediaViewer.shortcutGroups.${keyof (typeof en)["mediaViewer"]["shortcutGroups"]}`;
  items: { keys: string[]; label: ShortcutLabel }[];
}

/** Keyboard shortcuts, as listed in the shortcuts help. */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "mediaViewer.shortcutGroups.general",
    items: [
      { keys: ["PgUp", "PgDn"], label: "mediaViewer.shortcuts.previousNext" },
      { keys: ["Home", "End"], label: "mediaViewer.shortcuts.firstLast" },
      { keys: ["F"], label: "mediaViewer.shortcuts.fullscreen" },
      { keys: ["Esc"], label: "mediaViewer.shortcuts.exitFullscreen" },
      { keys: ["Ctrl+O"], label: "mediaViewer.shortcuts.open" },
      { keys: ["Delete"], label: "mediaViewer.shortcuts.trash" },
      { keys: ["?"], label: "mediaViewer.shortcuts.help" },
    ],
  },
  {
    title: "mediaViewer.shortcutGroups.pictures",
    items: [
      { keys: ["←", "→"], label: "mediaViewer.shortcuts.previousNext" },
      { keys: ["+", "Ctrl+="], label: "mediaViewer.shortcuts.zoomIn" },
      { keys: ["-", "Ctrl+-"], label: "mediaViewer.shortcuts.zoomOut" },
      { keys: ["0", "Ctrl+0"], label: "mediaViewer.shortcuts.fit" },
      { keys: ["1"], label: "mediaViewer.shortcuts.actualSize" },
      { keys: ["R"], label: "mediaViewer.shortcuts.rotateRight" },
      { keys: ["Shift+R"], label: "mediaViewer.shortcuts.rotateLeft" },
    ],
  },
  {
    title: "mediaViewer.shortcutGroups.videos",
    items: [
      { keys: ["Space"], label: "mediaViewer.shortcuts.playPause" },
      { keys: ["←", "→"], label: "mediaViewer.shortcuts.seek" },
      { keys: ["↑", "↓"], label: "mediaViewer.shortcuts.volume" },
      { keys: ["M"], label: "mediaViewer.shortcuts.mute" },
      { keys: ["L"], label: "mediaViewer.shortcuts.loop" },
    ],
  },
];
