import * as eden from "@edenapp/client";
import { createDialogs, DialogHost } from "@edenapp/solid-kit/dialogs";
import {
  button,
  filePicker,
  menu,
  notification,
  separator,
  submenu,
  title,
  waitForEdenFrame,
  when,
} from "@edenapp/tablets";
import type {
  FileHandlerInfo,
  FileOpenedEvent,
  FilesystemHandle,
  FilesystemLocation,
} from "@edenapp/types";
import {
  FiChevronLeft,
  FiChevronRight,
  FiFolder,
  FiImage,
  FiMaximize,
  FiMaximize2,
  FiMinimize,
  FiMoreVertical,
  FiRotateCw,
  FiZoomIn,
  FiZoomOut,
} from "solid-icons/fi";
import {
  batch,
  type Component,
  createMemo,
  createSignal,
  For,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";
import { createFolderListing } from "./folder";
import { type ImageControls, ImageView } from "./ImageView";
import { initLocale, t } from "./i18n";
import {
  clampVolume,
  getFileName,
  getMediaKind,
  getMediaKindFromType,
  getParentPath,
  IMAGE_EXTENSIONS,
  joinPath,
  type MediaKind,
  neighbour,
  VIDEO_EXTENSIONS,
} from "./media";
import { SHORTCUT_GROUPS } from "./shortcuts";
import {
  type VideoControls,
  type VideoErrorReason,
  VideoView,
} from "./VideoView";

const APP_ID = "com.eden.media-viewer";
const SEEK_SECONDS = 5;
const VOLUME_STEP = 0.1;
/** Time without input before full screen hides the controls. */
const IDLE_MS = 2500;
/** Wait for the volume to settle before it is saved. */
const SAVE_DELAY_MS = 300;

interface OpenMedia {
  location: FilesystemLocation;
  name: string;
  kind: MediaKind;
  url: string;
  handle: FilesystemHandle;
}

let frameTitle: string | undefined;

/** Shows a title in the window frame, also before the frame is ready. */
function showTitle(title: string | undefined) {
  frameTitle = title;
  void waitForEdenFrame()
    .then((frame) => {
      if (frameTitle === undefined) frame.resetTitle();
      else frame.setTitle(frameTitle);
    })
    .catch((error) => {
      console.warn("Failed to set the Media Viewer title", error);
    });
}

function pushWarning(message: string) {
  void notification
    .push(t("mediaViewer.title"), message, { type: "warning", timeout: 5000 })
    .catch((error) => {
      console.warn("Failed to show Media Viewer notification", error);
    });
}

function closeHandle(handle: FilesystemHandle) {
  void eden.fs.close(handle).catch((error) => {
    console.warn("Failed to close media file", error);
  });
}

/** Media kind from the extension, or from the detected stream type. */
async function detectKind(name: string, url: string) {
  const kind = getMediaKind(name);
  if (kind) return kind;
  const response = await fetch(url, { method: "HEAD" });
  return getMediaKindFromType(response.headers.get("content-type"));
}

const App: Component = () => {
  const dialogs = createDialogs();
  const [media, setMedia] = createSignal<OpenMedia>();
  // The stream URL that could not be displayed, and why.
  const [failure, setFailure] = createSignal<{
    url: string;
    message: string;
  }>();
  const [fullscreen, setFullscreen] = createSignal(false);
  const [idle, setIdle] = createSignal(false);
  const [imageControls, setImageControls] = createSignal<ImageControls>();
  const [videoControls, setVideoControls] = createSignal<VideoControls>();
  const [videoPlaying, setVideoPlaying] = createSignal(false);
  const [volume, setVolume] = createSignal(1);
  const [muted, setMuted] = createSignal(false);
  const [loop, setLoop] = createSignal(false);
  let audibleVolume = 1;
  let idleTimer: number | undefined;
  let saveTimer: number | undefined;
  // The location that is shown, or that is opening.
  let target: FilesystemLocation | undefined;
  let loadVersion = 0;
  let disposed = false;

  const listing = createFolderListing({ currentName: () => media()?.name });
  const folder = listing.folder;

  const failedMessage = () => {
    const current = failure();
    return current && current.url === media()?.url
      ? current.message
      : undefined;
  };
  // The shown file is no longer in its folder.
  const removed = createMemo(() => {
    const current = media();
    const listed = folder();
    return (
      current !== undefined &&
      listing.contains(listed, current.location) &&
      !listed?.names.includes(current.name)
    );
  });
  const viewKind = () =>
    failedMessage() || removed() ? undefined : media()?.kind;

  // Position of the shown file in its folder; total is 0 until it is listed.
  const position = createMemo(() => {
    const current = media();
    const listed = folder();
    if (!current || !listing.contains(listed, current.location) || !listed)
      return { index: -1, total: 0 };
    return {
      index: listed.names.indexOf(current.name),
      total: listed.names.length,
    };
  });
  const canStep = (delta: number) => {
    const current = media();
    const listed = folder();
    if (!current || !listed || !listing.contains(listed, current.location))
      return false;
    return neighbour(listed.names, current.name, delta) !== undefined;
  };

  const writeVolume = () => {
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
    void Promise.all([
      eden.db.set("volume", String(volume())),
      eden.db.set("muted", String(muted())),
    ]).catch((error) => console.warn("Failed to save the volume", error));
  };
  const saveVolume = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(writeVolume, SAVE_DELAY_MS);
  };
  const changeVolume = (value: number) => {
    const next = clampVolume(value);
    setVolume(next);
    if (next > 0) audibleVolume = next;
    setMuted(next === 0);
    saveVolume();
  };
  const toggleMute = () => {
    if (muted() || volume() === 0) {
      if (volume() === 0) setVolume(audibleVolume);
      setMuted(false);
    } else {
      setMuted(true);
    }
    saveVolume();
  };
  const loadVolume = async () => {
    try {
      const [saved, savedMuted] = await Promise.all([
        eden.db.get("volume"),
        eden.db.get("muted"),
      ]);
      const value = Number(saved.value);
      if (saved.value !== undefined && Number.isFinite(value)) {
        setVolume(clampVolume(value));
        if (volume() > 0) audibleVolume = volume();
      }
      setMuted(savedMuted.value === "true");
    } catch (error) {
      console.warn("Failed to load the volume", error);
    }
  };

  const clearMedia = () => {
    const previous = media();
    loadVersion++;
    target = undefined;
    setMedia(undefined);
    setFullscreen(false);
    showTitle(undefined);
    if (previous) closeHandle(previous.handle);
  };

  const openMedia = async (location: FilesystemLocation) => {
    const name = getFileName(location.path);
    const version = ++loadVersion;
    target = location;
    let handle: FilesystemHandle | undefined;
    try {
      handle = await eden.fs.open(location, { mode: "read" });
      const url = await eden.fs.streamUrl(handle);
      const kind = await detectKind(name, url);
      if (version !== loadVersion || disposed) {
        closeHandle(handle);
        return;
      }
      if (!kind) {
        closeHandle(handle);
        target = media()?.location;
        pushWarning(t("mediaViewer.unsupported", { name }));
        return;
      }
      const previous = media();
      const opened = { location, name, kind, url, handle };
      batch(() => {
        // An opened hidden or extensionless file joins a listed folder.
        listing.include(location);
        setMedia(opened);
      });
      showTitle(name);
      if (previous) closeHandle(previous.handle);
    } catch (error) {
      if (handle) closeHandle(handle);
      if (version !== loadVersion) return;
      target = media()?.location;
      listing.forget(location);
      console.warn("Failed to open media file", error);
      pushWarning(t("mediaViewer.failedToOpen", { name }));
      return;
    }
    await listing.load(location);
  };

  /** Opens the file `pick` selects from the listing, skipping non-files. */
  const openFromListing = async (
    pick: (names: string[], from: string) => string | undefined,
  ): Promise<void> => {
    const from = target;
    for (;;) {
      const listed = folder();
      if (!from || !listed || !listing.contains(listed, from)) return;
      const name = pick(listed.names, getFileName(from.path));
      if (!name) return;
      const location = {
        volume: listed.volume,
        path: joinPath(listed.path, name),
      };
      if (await listing.ensureFile(location)) {
        if (target === from) await openMedia(location);
        return;
      }
    }
  };
  const step = (delta: number) =>
    void openFromListing((names, from) => neighbour(names, from, delta));
  const jump = (end: "first" | "last") =>
    void openFromListing((names, from) => {
      const name = end === "first" ? names[0] : names.at(-1);
      return name === from ? undefined : name;
    });

  const openFromPicker = async () => {
    try {
      const location = await filePicker.openFile({
        title: t("mediaViewer.openMedia"),
        filters: [
          {
            name: t("mediaViewer.mediaFiles"),
            extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS],
          },
        ],
      });
      if (location) await openMedia(location);
    } catch (error) {
      console.warn("Failed to pick a media file", error);
      pushWarning(t("mediaViewer.pickerUnavailable"));
    }
  };

  const supportsTrash = async (volumeId: string) => {
    try {
      const volumes = await eden.volume.list();
      return volumes.some(
        (candidate) => candidate.id === volumeId && candidate.supportsTrash,
      );
    } catch {
      return false;
    }
  };

  const moveToTrash = async () => {
    const current = media();
    if (!current) return;
    if (!(await supportsTrash(current.location.volume))) {
      pushWarning(t("mediaViewer.trashUnavailable"));
      return;
    }
    const confirmed = await dialogs.confirm({
      title: t("mediaViewer.moveToTrash"),
      message: t("mediaViewer.trashConfirmation", { name: current.name }),
      confirmLabel: t("mediaViewer.moveToTrash"),
      cancelLabel: t("common.cancel"),
      tone: "danger",
    });
    if (!confirmed || media() !== current) return;
    try {
      const operation = await eden.fs.trash(current.location);
      await operation.result();
    } catch (error) {
      console.warn("Failed to move a file to Trash", error);
      pushWarning(t("mediaViewer.trashFailed", { name: current.name }));
      return;
    }
    if (media() !== current) return;
    listing.forget(current.location);
    await openFromListing(
      (names, from) => neighbour(names, from, 1) ?? neighbour(names, from, -1),
    );
    // Nothing else could be opened from the folder.
    if (media() === current && target === current.location) clearMedia();
  };

  const wake = () => {
    setIdle(false);
    window.clearTimeout(idleTimer);
    if (fullscreen())
      idleTimer = window.setTimeout(() => setIdle(true), IDLE_MS);
  };
  // Controls stay visible while a video is paused.
  const hideControls = () =>
    fullscreen() && idle() && !(viewKind() === "video" && !videoPlaying());

  // Full screen fills the app's own view and hides the app's controls.
  const setFullscreenMode = (enabled: boolean) => {
    setFullscreen(enabled && media() !== undefined);
    wake();
  };
  const toggleFullscreen = () => setFullscreenMode(!fullscreen());

  // A view reports the URL it failed on, so an error from a view that was
  // replaced is not shown for the new file.
  const handleImageError = (url: string) => {
    const current = media();
    if (!current || current.url !== url) return;
    const message = t("mediaViewer.failedToDisplay", { name: current.name });
    setFailure({ url, message });
    pushWarning(message);
  };
  const handleVideoError = (url: string, reason: VideoErrorReason) => {
    const current = media();
    if (!current || current.url !== url) return;
    const message =
      reason === "unsupported"
        ? t("mediaViewer.unsupportedVideo", { name: current.name })
        : t("mediaViewer.failedToDisplay", { name: current.name });
    setFailure({ url, message });
    pushWarning(message);
  };

  const showShortcuts = () =>
    void dialogs.alert({
      title: t("mediaViewer.keyboardShortcuts"),
      size: "md",
      okLabel: t("common.close"),
      message: (
        <div class="media-viewer__shortcuts eden-flex-col eden-gap-md">
          <For each={SHORTCUT_GROUPS}>
            {(group) => (
              <section class="eden-flex-col eden-gap-xs">
                <h3 class="eden-text-sm eden-font-semibold eden-text-secondary">
                  {t(group.title)}
                </h3>
                <dl class="media-viewer__shortcut-list">
                  <For each={group.items}>
                    {(item) => (
                      <>
                        <dt class="eden-flex eden-gap-xs">
                          <For each={item.keys}>
                            {(key) => <kbd>{key}</kbd>}
                          </For>
                        </dt>
                        <dd>{t(item.label)}</dd>
                      </>
                    )}
                  </For>
                </dl>
              </section>
            )}
          </For>
        </div>
      ),
    });

  const openWithItems = async (location: FilesystemLocation) => {
    let handlers: FileHandlerInfo[] = [];
    try {
      handlers = await eden.file.getSupportedHandlers(location);
    } catch (error) {
      console.warn("Failed to list apps for a file", error);
    }
    const items = handlers
      .filter(
        (handler, index) =>
          handler.appId !== APP_ID &&
          handlers.findIndex((other) => other.appId === handler.appId) ===
            index,
      )
      .sort((a, b) =>
        (a.appName || a.appId).localeCompare(b.appName || b.appId),
      )
      .map((handler) =>
        button(
          `open-with-${handler.appId}`,
          handler.appName || handler.appId,
          () => {
            void eden.file
              .openWith(location, handler.appId)
              .then((operation) => operation.result())
              .catch(() =>
                pushWarning(
                  t("mediaViewer.failedToOpen", {
                    name: getFileName(location.path),
                  }),
                ),
              );
          },
          { icon: { type: "app", appId: handler.appId } },
        ),
      );
    return items.length > 0
      ? items
      : [
          button("no-other-apps", t("mediaViewer.noOtherApps"), () => {}, {
            disabled: true,
          }),
        ];
  };

  const mediaMenu = menu(
    (data: {
      current: OpenMedia;
      openWith: ReturnType<typeof button>[];
      canTrash: boolean;
    }) => {
      const image = viewKind() === "image" ? imageControls() : undefined;
      return [
        title(data.current.name),
        submenu("open-with", t("mediaViewer.openWith"), data.openWith, {
          icon: "external-link",
        }),
        button(
          "show-in-folder",
          t("mediaViewer.showInFiles"),
          () => {
            void eden.file
              .open({
                volume: data.current.location.volume,
                path: getParentPath(data.current.location.path),
              })
              .then((operation) => operation.result())
              .catch((error) =>
                console.warn("Failed to show the folder", error),
              );
          },
          { icon: "folder" },
        ),
        when(image !== undefined, separator()),
        when(
          image !== undefined,
          button(
            "rotate-left",
            t("mediaViewer.rotateLeft"),
            () => image?.rotate(-1),
            { icon: "rotate-ccw" },
          ),
        ),
        when(
          image !== undefined,
          button(
            "rotate-right",
            t("mediaViewer.rotateRight"),
            () => image?.rotate(1),
            { icon: "rotate-cw" },
          ),
        ),
        when(
          image !== undefined,
          button("fit", t("mediaViewer.fit"), () => image?.fit(), {
            icon: "minimize-2",
          }),
        ),
        when(
          image !== undefined,
          button(
            "actual-size",
            t("mediaViewer.actualSize"),
            () => image?.actualSize(),
            { icon: "maximize-2", checked: image?.isActualSize() },
          ),
        ),
        separator(),
        button(
          "trash",
          t("mediaViewer.moveToTrash"),
          () => void moveToTrash(),
          { icon: "trash-2", danger: true, disabled: !data.canTrash },
        ),
      ];
    },
  );

  const showMenu = async (position: { left: number; top: number }) => {
    const current = media();
    if (!current) return;
    const [openWith, canTrash] = await Promise.all([
      openWithItems(current.location),
      supportsTrash(current.location.volume),
    ]);
    if (media() !== current) return;
    await mediaMenu.show({ current, openWith, canTrash }, position);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    wake();
    if (event.defaultPrevented || event.altKey) return;
    // A dialog handles its own keys.
    if (document.querySelector('[aria-modal="true"]')) return;
    const element = event.target;
    const onSlider =
      element instanceof HTMLInputElement && element.type === "range";
    if (
      !onSlider &&
      (element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        (element instanceof HTMLElement && element.isContentEditable))
    )
      return;

    const kind = viewKind();
    const video = kind === "video" ? videoControls() : undefined;
    const image = kind === "image" ? imageControls() : undefined;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };

    // Treat Cmd like Ctrl.
    if (event.ctrlKey || event.metaKey) {
      switch (event.key.toLowerCase()) {
        case "o":
          return run(() => void openFromPicker());
        case "=":
        case "+":
          if (image) run(() => image.zoomIn());
          return;
        case "-":
          if (image) run(() => image.zoomOut());
          return;
        case "0":
          if (image) run(() => image.fit());
          return;
      }
      return;
    }

    switch (event.key) {
      case "PageDown":
        return run(() => step(1));
      case "PageUp":
        return run(() => step(-1));
      case "Home":
        if (!onSlider) run(() => jump("first"));
        return;
      case "End":
        if (!onSlider) run(() => jump("last"));
        return;
      case "ArrowRight":
      case "ArrowLeft": {
        if (onSlider) return;
        const direction = event.key === "ArrowRight" ? 1 : -1;
        return run(() =>
          video ? video.seekBy(direction * SEEK_SECONDS) : step(direction),
        );
      }
      case "ArrowUp":
      case "ArrowDown":
        if (video && !onSlider)
          run(() =>
            changeVolume(
              (muted() ? 0 : volume()) +
                (event.key === "ArrowUp" ? VOLUME_STEP : -VOLUME_STEP),
            ),
          );
        return;
      case "f":
      case "F":
        return run(toggleFullscreen);
      case "Escape":
        if (fullscreen()) run(() => setFullscreenMode(false));
        return;
      case "?":
        return run(showShortcuts);
      case "Delete":
        if (media()) run(() => void moveToTrash());
        return;
      case " ":
        if (video) run(() => video.togglePlay());
        return;
      case "m":
      case "M":
        if (video) run(toggleMute);
        return;
      case "l":
      case "L":
        if (video) run(() => setLoop((value) => !value));
        return;
      case "+":
      case "=":
        if (image) run(() => image.zoomIn());
        return;
      case "-":
        if (image) run(() => image.zoomOut());
        return;
      case "0":
        if (image) run(() => image.fit());
        return;
      case "1":
        if (image) run(() => image.actualSize());
        return;
      case "r":
      case "R":
        if (image) run(() => image.rotate(event.shiftKey ? -1 : 1));
        return;
    }
  };

  const handleFileOpened = (data: FileOpenedEvent) => {
    if (!data.isDirectory && data.location.path) void openMedia(data.location);
  };

  onMount(() => {
    void initLocale();
    void loadVolume();

    const launchFile = window.edenAPI.getLaunchFile();
    if (launchFile) void openMedia(launchFile);

    void eden.file.subscribe("opened", handleFileOpened);
    window.addEventListener("keydown", handleKeyDown);

    onCleanup(() => {
      disposed = true;
      void eden.file.unsubscribe("opened", handleFileOpened);
      window.removeEventListener("keydown", handleKeyDown);
      window.clearTimeout(idleTimer);
      if (saveTimer !== undefined) writeVolume();
      listing.dispose();
      const current = media();
      if (current) closeHandle(current.handle);
    });
  });

  const iconButton = "eden-btn eden-btn-ghost eden-btn-square";
  const navButton =
    "eden-btn eden-btn-secondary eden-btn-square eden-shadow-md";

  return (
    <main
      class="media-viewer eden-flex-col"
      classList={{
        "media-viewer--fullscreen": fullscreen(),
        "media-viewer--idle": hideControls(),
      }}
      onPointerMove={wake}
      onPointerDown={wake}
      onFocusIn={wake}
    >
      <Show when={!fullscreen()}>
        <header class="media-viewer__toolbar eden-flex eden-items-center eden-gap-xs eden-p-xs">
          <button
            type="button"
            class="eden-btn eden-btn-ghost"
            title={t("mediaViewer.openMedia")}
            onClick={() => void openFromPicker()}
          >
            <FiFolder />
            {t("mediaViewer.open")}
          </button>
          <span
            class="media-viewer__position eden-text-sm eden-text-secondary"
            aria-live="polite"
          >
            <Show when={position().total > 1 && position().index >= 0}>
              {t("mediaViewer.position", {
                current: position().index + 1,
                total: position().total,
              })}
            </Show>
          </span>
          <span class="media-viewer__spacer" />
          <Show when={viewKind() === "image"}>
            <button
              type="button"
              class={iconButton}
              aria-label={t("mediaViewer.zoomOut")}
              title={t("mediaViewer.zoomOut")}
              onClick={() => imageControls()?.zoomOut()}
            >
              <FiZoomOut />
            </button>
            <span class="media-viewer__zoom eden-text-sm">
              {imageControls()?.zoomPercent() ?? 100}%
            </span>
            <button
              type="button"
              class={iconButton}
              aria-label={t("mediaViewer.zoomIn")}
              title={t("mediaViewer.zoomIn")}
              onClick={() => imageControls()?.zoomIn()}
            >
              <FiZoomIn />
            </button>
            <button
              type="button"
              class={`${iconButton} media-viewer__actual-size`}
              classList={{
                "media-viewer__toggle--on":
                  imageControls()?.isActualSize() ?? false,
              }}
              aria-label={t("mediaViewer.actualSize")}
              aria-pressed={imageControls()?.isActualSize() ?? false}
              title={
                imageControls()?.isActualSize()
                  ? t("mediaViewer.fit")
                  : t("mediaViewer.actualSize")
              }
              onClick={() => imageControls()?.toggleActualSize()}
            >
              <Show when={imageControls()?.isActualSize()} fallback="1:1">
                <FiMaximize2 />
              </Show>
            </button>
            <button
              type="button"
              class={iconButton}
              aria-label={t("mediaViewer.rotateRight")}
              title={t("mediaViewer.rotateRight")}
              onClick={() => imageControls()?.rotate(1)}
            >
              <FiRotateCw />
            </button>
          </Show>
          <button
            type="button"
            class={iconButton}
            aria-label={t("mediaViewer.fullscreen")}
            title={t("mediaViewer.fullscreen")}
            disabled={!media()}
            onClick={toggleFullscreen}
          >
            <FiMaximize />
          </button>
          <button
            type="button"
            class={iconButton}
            aria-label={t("mediaViewer.more")}
            title={t("mediaViewer.more")}
            disabled={!media()}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              void showMenu({ left: rect.left, top: rect.bottom });
            }}
          >
            <FiMoreVertical />
          </button>
        </header>
      </Show>

      {/* biome-ignore lint/a11y/noStaticElementInteractions: double-click and right-click are pointer shortcuts; keys and the toolbar do the same. */}
      <div
        class="media-viewer__stage"
        onDblClick={(event) => {
          if (
            (event.target as Element).closest(
              "button, input, .media-viewer__controls",
            )
          )
            return;
          if (media()) toggleFullscreen();
        }}
        onContextMenu={(event) => {
          if (!media()) return;
          event.preventDefault();
          void showMenu({ left: event.clientX, top: event.clientY });
        }}
      >
        <Switch>
          <Match when={!media()}>
            <div class="media-viewer__message eden-flex-col eden-items-center eden-gap-md eden-p-lg">
              <FiImage size={48} class="eden-text-tertiary" />
              <h2 class="eden-text-lg eden-font-semibold">
                {t("mediaViewer.emptyTitle")}
              </h2>
              <p class="eden-text-secondary">{t("mediaViewer.emptyHint")}</p>
              <button
                type="button"
                class="eden-btn eden-btn-primary"
                onClick={() => void openFromPicker()}
              >
                <FiFolder />
                {t("mediaViewer.open")}
              </button>
            </div>
          </Match>
          <Match when={removed()}>
            <div class="media-viewer__message media-viewer__removed eden-flex-col eden-items-center eden-gap-md eden-p-lg">
              <FiImage size={48} class="eden-text-tertiary" />
              <p class="eden-text-secondary">
                {t("mediaViewer.removed", { name: media()?.name ?? "" })}
              </p>
            </div>
          </Match>
          <Match when={failedMessage()}>
            {(message) => (
              <div class="media-viewer__message media-viewer__failure eden-flex-col eden-items-center eden-gap-md eden-p-lg">
                <FiImage size={48} class="eden-text-tertiary" />
                <p class="eden-text-secondary">{message()}</p>
              </div>
            )}
          </Match>
          <Match when={media()?.kind === "image" && media()} keyed>
            {(current) => (
              <ImageView
                url={current.url}
                name={current.name}
                ref={setImageControls}
                onError={handleImageError}
              />
            )}
          </Match>
          <Match when={media()?.kind === "video" && media()} keyed>
            {(current) => (
              <VideoView
                url={current.url}
                volume={volume()}
                muted={muted()}
                loop={loop()}
                ref={setVideoControls}
                onVolumeInput={changeVolume}
                onToggleMute={toggleMute}
                onToggleLoop={() => setLoop((value) => !value)}
                onPlayingChange={setVideoPlaying}
                onError={handleVideoError}
              />
            )}
          </Match>
        </Switch>

        <Show when={position().total > 1 || removed()}>
          <button
            type="button"
            class={`${navButton} media-viewer__nav media-viewer__nav--previous`}
            aria-label={t("mediaViewer.previous")}
            title={t("mediaViewer.previous")}
            disabled={!canStep(-1)}
            onClick={() => step(-1)}
          >
            <FiChevronLeft />
          </button>
          <button
            type="button"
            class={`${navButton} media-viewer__nav media-viewer__nav--next`}
            aria-label={t("mediaViewer.next")}
            title={t("mediaViewer.next")}
            disabled={!canStep(1)}
            onClick={() => step(1)}
          >
            <FiChevronRight />
          </button>
        </Show>

        <Show when={fullscreen()}>
          <button
            type="button"
            class={`${navButton} media-viewer__exit-fullscreen`}
            aria-label={t("mediaViewer.exitFullscreen")}
            title={t("mediaViewer.exitFullscreen")}
            onClick={toggleFullscreen}
          >
            <FiMinimize />
          </button>
        </Show>
      </div>
      <DialogHost dialogs={dialogs} />
    </main>
  );
};

export default App;
