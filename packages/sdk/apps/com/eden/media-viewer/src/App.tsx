import * as eden from "@edenapp/client";
import { filePicker, notification, waitForEdenFrame } from "@edenapp/tablets";
import type {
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
  FiRotateCw,
  FiZoomIn,
  FiZoomOut,
} from "solid-icons/fi";
import {
  type Component,
  createMemo,
  createSignal,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";
import { type ImageControls, ImageView } from "./ImageView";
import { initLocale, t } from "./i18n";
import {
  getFileName,
  getMediaKind,
  getParentPath,
  IMAGE_EXTENSIONS,
  joinPath,
  listMediaFiles,
  type MediaKind,
  VIDEO_EXTENSIONS,
} from "./media";
import { type VideoControls, VideoView } from "./VideoView";

const SEEK_SECONDS = 5;

interface OpenMedia {
  location: FilesystemLocation;
  name: string;
  kind: MediaKind;
  url: string;
  handle: FilesystemHandle;
}

interface Folder {
  volume: string;
  path: string;
  names: string[];
}

function pushWarning(message: string) {
  void notification
    .push(t("mediaViewer.title"), message, { type: "warning", timeout: 5000 })
    .catch((error) => {
      console.warn("Failed to show Media Viewer notification", error);
    });
}

let frameTitle: string | undefined;

/** Shows the file name in the window title, also before the frame is ready. */
function showTitle(title: string) {
  frameTitle = title;
  void waitForEdenFrame()
    .then((frame) => {
      frame.setTitle(frameTitle ?? title);
    })
    .catch((error) => {
      console.warn("Failed to set the Media Viewer title", error);
    });
}

function closeHandle(handle: FilesystemHandle) {
  void eden.fs.close(handle).catch((error) => {
    console.warn("Failed to close media file", error);
  });
}

const App: Component = () => {
  let root: HTMLElement | undefined;
  const [media, setMedia] = createSignal<OpenMedia>();
  const [failed, setFailed] = createSignal(false);
  const [folder, setFolder] = createSignal<Folder>();
  const [fullscreen, setFullscreen] = createSignal(false);
  const [imageControls, setImageControls] = createSignal<ImageControls>();
  const [videoControls, setVideoControls] = createSignal<VideoControls>();
  // The location that is shown, or that is opening.
  let target: FilesystemLocation | undefined;
  let loadVersion = 0;
  let disposed = false;

  // Position of the shown file in its folder; total is 0 until it is listed.
  const position = createMemo(() => {
    const current = media();
    const listed = folder();
    if (
      !current ||
      !listed ||
      listed.volume !== current.location.volume ||
      listed.path !== getParentPath(current.location.path)
    )
      return { index: -1, total: 0 };
    return {
      index: listed.names.indexOf(current.name),
      total: listed.names.length,
    };
  });

  const loadFolder = async (location: FilesystemLocation, version: number) => {
    const path = getParentPath(location.path);
    const name = getFileName(location.path);
    const listed = folder();
    if (
      listed?.volume === location.volume &&
      listed.path === path &&
      listed.names.includes(name)
    )
      return;
    let names: string[];
    try {
      names = listMediaFiles(
        await eden.fs.readdir({ volume: location.volume, path }),
      );
    } catch (error) {
      console.warn("Failed to list media folder", error);
      names = [];
    }
    if (version !== loadVersion) return;
    if (!names.includes(name)) names = [name];
    setFolder({ volume: location.volume, path, names });
  };

  const openMedia = async (location: FilesystemLocation) => {
    const name = getFileName(location.path);
    const kind = getMediaKind(name);
    if (!kind) {
      pushWarning(t("mediaViewer.unsupported", { name }));
      return;
    }

    const version = ++loadVersion;
    target = location;
    let handle: FilesystemHandle | undefined;
    try {
      handle = await eden.fs.open(location, { mode: "read" });
      const url = await eden.fs.streamUrl(handle);
      if (version !== loadVersion || disposed) {
        closeHandle(handle);
        return;
      }
      const previous = media();
      setFailed(false);
      setMedia({ location, name, kind, url, handle });
      showTitle(name);
      if (previous) closeHandle(previous.handle);
    } catch (error) {
      if (handle) closeHandle(handle);
      if (version !== loadVersion) return;
      target = media()?.location;
      console.warn("Failed to open media file", error);
      pushWarning(t("mediaViewer.failedToOpen", { name }));
      return;
    }
    await loadFolder(location, version);
  };

  const step = (delta: number) => {
    const listed = folder();
    if (!target || !listed) return;
    const index = listed.names.indexOf(getFileName(target.path));
    const next = listed.names[index + delta];
    if (index < 0 || !next) return;
    void openMedia({
      volume: listed.volume,
      path: joinPath(listed.path, next),
    });
  };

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
    }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void root?.requestFullscreen().catch((error) => {
        console.warn("Failed to enter full screen", error);
      });
    }
  };

  const handleDisplayError = () => {
    const current = media();
    if (!current) return;
    setFailed(true);
    pushWarning(t("mediaViewer.failedToDisplay", { name: current.name }));
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.metaKey) return;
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

    if (event.ctrlKey) {
      if (event.key.toLowerCase() === "o") {
        event.preventDefault();
        void openFromPicker();
      }
      return;
    }

    const kind = failed() ? undefined : media()?.kind;
    const video = kind === "video" ? videoControls() : undefined;
    const image = kind === "image" ? imageControls() : undefined;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };

    switch (event.key) {
      case "PageDown":
        return run(() => step(1));
      case "PageUp":
        return run(() => step(-1));
      case "ArrowRight":
      case "ArrowLeft": {
        if (onSlider) return;
        const direction = event.key === "ArrowRight" ? 1 : -1;
        return run(() =>
          video ? video.seekBy(direction * SEEK_SECONDS) : step(direction),
        );
      }
      case "f":
      case "F":
        return run(toggleFullscreen);
      case " ":
        if (video) run(() => video.togglePlay());
        return;
      case "m":
      case "M":
        if (video) run(() => video.toggleMute());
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
      case "r":
      case "R":
        if (image) run(() => image.rotate());
        return;
    }
  };

  const handleFileOpened = (data: FileOpenedEvent) => {
    if (!data.isDirectory && data.location.path) void openMedia(data.location);
  };

  const handleFullscreenChange = () => {
    setFullscreen(document.fullscreenElement === root);
  };

  onMount(() => {
    void initLocale();

    const launchFile = window.edenAPI.getLaunchFile();
    if (launchFile) void openMedia(launchFile);

    void eden.file.subscribe("opened", handleFileOpened);
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("fullscreenchange", handleFullscreenChange);

    onCleanup(() => {
      disposed = true;
      void eden.file.unsubscribe("opened", handleFileOpened);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      const current = media();
      if (current) closeHandle(current.handle);
    });
  });

  const iconButton = "eden-btn eden-btn-ghost eden-btn-square";
  const navButton =
    "eden-btn eden-btn-secondary eden-btn-square eden-shadow-md";

  return (
    <main
      ref={root}
      class="media-viewer eden-flex-col"
      classList={{ "media-viewer--fullscreen": fullscreen() }}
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
          <Show when={position().total > 1}>
            <span class="media-viewer__position eden-text-sm eden-text-secondary">
              {t("mediaViewer.position", {
                current: position().index + 1,
                total: position().total,
              })}
            </span>
          </Show>
          <span class="media-viewer__spacer" />
          <Show when={media()?.kind === "image" && !failed()}>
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
              class={iconButton}
              aria-label={t("mediaViewer.fit")}
              title={t("mediaViewer.fit")}
              onClick={() => imageControls()?.fit()}
            >
              <FiMaximize2 />
            </button>
            <button
              type="button"
              class={iconButton}
              aria-label={t("mediaViewer.rotate")}
              title={t("mediaViewer.rotate")}
              onClick={() => imageControls()?.rotate()}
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
        </header>
      </Show>

      {/* biome-ignore lint/a11y/noStaticElementInteractions: double-click is a pointer shortcut; the F key and the toolbar button do the same. */}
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
          <Match when={failed()}>
            <div class="media-viewer__message eden-flex-col eden-items-center eden-gap-md eden-p-lg">
              <FiImage size={48} class="eden-text-tertiary" />
              <p class="eden-text-secondary">
                {t("mediaViewer.failedToDisplay", {
                  name: media()?.name ?? "",
                })}
              </p>
            </div>
          </Match>
          <Match when={media()?.kind === "image" && media()} keyed>
            {(current) => (
              <ImageView
                url={current.url}
                name={current.name}
                ref={setImageControls}
                onError={handleDisplayError}
              />
            )}
          </Match>
          <Match when={media()?.kind === "video" && media()} keyed>
            {(current) => (
              <VideoView
                url={current.url}
                ref={setVideoControls}
                onError={handleDisplayError}
              />
            )}
          </Match>
        </Switch>

        <Show when={position().total > 1}>
          <button
            type="button"
            class={`${navButton} media-viewer__nav media-viewer__nav--previous`}
            aria-label={t("mediaViewer.previous")}
            title={t("mediaViewer.previous")}
            disabled={position().index <= 0}
            onClick={() => step(-1)}
          >
            <FiChevronLeft />
          </button>
          <button
            type="button"
            class={`${navButton} media-viewer__nav media-viewer__nav--next`}
            aria-label={t("mediaViewer.next")}
            title={t("mediaViewer.next")}
            disabled={position().index >= position().total - 1}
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
    </main>
  );
};

export default App;
