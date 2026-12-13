import {
  FiMusic,
  FiPause,
  FiPlay,
  FiRepeat,
  FiRotateCcw,
  FiVolume2,
  FiVolumeX,
} from "solid-icons/fi";
import {
  createEffect,
  createSignal,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";
import { t } from "./i18n";
import { formatTime, seekTarget } from "./media";
import { useDelayed } from "./useDelayed";

/** Time to wait for a second click before a click toggles playback. */
const CLICK_DELAY_MS = 250;

export type VideoErrorReason = "unsupported" | "damaged";

export interface VideoControls {
  togglePlay(): void;
  seekBy(seconds: number): void;
}

interface VideoViewProps {
  url: string;
  volume: number;
  muted: boolean;
  loop: boolean;
  ref: (controls: VideoControls) => void;
  onVolumeInput: (volume: number) => void;
  onToggleMute: () => void;
  onToggleLoop: () => void;
  onPlayingChange: (playing: boolean) => void;
  onError: (url: string, reason: VideoErrorReason) => void;
}

export function VideoView(props: VideoViewProps) {
  let video: HTMLVideoElement | undefined;
  let clickTimer: number | undefined;
  const [playing, setPlaying] = createSignal(false);
  const [ended, setEnded] = createSignal(false);
  const [time, setTime] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [buffering, setBuffering] = createSignal(false);
  const [audioOnly, setAudioOnly] = createSignal(false);
  const showSpinner = useDelayed(buffering);

  const updatePlaying = (value: boolean) => {
    setPlaying(value);
    props.onPlayingChange(value);
  };

  const updateDuration = () => {
    if (!video) return;
    if (Number.isFinite(video.duration)) {
      setDuration(video.duration);
    } else if (video.seekable.length > 0) {
      setDuration(video.seekable.end(video.seekable.length - 1));
    }
  };

  const controls: VideoControls = {
    togglePlay: () => {
      if (!video) return;
      if (video.paused || video.ended) {
        void video.play().catch(() => undefined);
      } else {
        video.pause();
      }
    },
    seekBy: (seconds) => {
      if (!video) return;
      const target = seekTarget(video.currentTime, seconds, duration());
      if (target !== undefined) video.currentTime = target;
    },
  };

  // A double-click toggles full screen, so a click waits to see if a second
  // click follows before it toggles playback.
  const handleClick = () => {
    if (clickTimer !== undefined) return;
    clickTimer = window.setTimeout(() => {
      clickTimer = undefined;
      controls.togglePlay();
    }, CLICK_DELAY_MS);
  };
  const cancelClick = () => {
    window.clearTimeout(clickTimer);
    clickTimer = undefined;
  };

  createEffect(() => {
    if (!video) return;
    video.volume = props.volume;
    video.muted = props.muted;
    video.loop = props.loop;
  });

  onMount(() => {
    props.ref(controls);
    onCleanup(() => {
      cancelClick();
      // Stop loading before the app closes the file handle.
      if (!video) return;
      video.pause();
      video.removeAttribute("src");
      video.load();
    });
  });

  const silent = () => props.muted || props.volume === 0;
  const playLabel = () =>
    ended()
      ? t("mediaViewer.replay")
      : playing()
        ? t("mediaViewer.pause")
        : t("mediaViewer.play");

  return (
    <div class="media-viewer__video eden-flex-col">
      <div class="media-viewer__video-frame">
        {/* biome-ignore lint/a11y/useMediaCaption: local video files do not come with caption tracks. */}
        <video
          ref={video}
          class="media-viewer__video-element"
          src={props.url}
          autoplay
          playsinline
          onClick={handleClick}
          onDblClick={cancelClick}
          onPlay={() => {
            setEnded(false);
            updatePlaying(true);
          }}
          onPause={() => {
            setBuffering(false);
            updatePlaying(false);
          }}
          onEnded={() => {
            setEnded(true);
            updatePlaying(false);
          }}
          onWaiting={() => setBuffering(true)}
          onStalled={(event) => {
            if (!event.currentTarget.paused) setBuffering(true);
          }}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onSeeking={(event) => setEnded(event.currentTarget.ended)}
          onSeeked={(event) => {
            setBuffering(false);
            setEnded(event.currentTarget.ended);
          }}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => {
            const element = event.currentTarget;
            setAudioOnly(element.videoWidth === 0 && element.videoHeight === 0);
            updateDuration();
          }}
          onDurationChange={updateDuration}
          onError={(event) => {
            const code = event.currentTarget.error?.code;
            props.onError(
              props.url,
              code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
                ? "unsupported"
                : "damaged",
            );
          }}
        />
        <Switch>
          <Match when={ended() && !props.loop}>
            <button
              type="button"
              class="media-viewer__overlay-action eden-btn eden-btn-secondary eden-shadow-md"
              onClick={() => controls.togglePlay()}
            >
              <FiRotateCcw />
              {t("mediaViewer.replay")}
            </button>
          </Match>
          <Match when={audioOnly()}>
            <div class="media-viewer__audio-only eden-flex-col eden-items-center eden-gap-sm">
              <FiMusic size={48} />
              <span class="eden-text-sm">{t("mediaViewer.noPicture")}</span>
            </div>
          </Match>
        </Switch>
        <Show when={showSpinner()}>
          <div
            class="media-viewer__spinner eden-spinner"
            role="status"
            aria-label={t("mediaViewer.buffering")}
          />
        </Show>
      </div>
      <div class="media-viewer__controls eden-flex eden-items-center eden-gap-sm eden-p-xs eden-surface-secondary">
        <button
          type="button"
          class="eden-btn eden-btn-ghost eden-btn-square"
          aria-label={playLabel()}
          title={playLabel()}
          onClick={() => controls.togglePlay()}
        >
          <Switch fallback={<FiPlay />}>
            <Match when={ended()}>
              <FiRotateCcw />
            </Match>
            <Match when={playing()}>
              <FiPause />
            </Match>
          </Switch>
        </button>
        <span class="media-viewer__time eden-text-sm">
          {formatTime(time())}
        </span>
        <input
          type="range"
          class="eden-range-input"
          aria-label={t("mediaViewer.seek")}
          aria-valuetext={`${formatTime(time())} / ${formatTime(duration())}`}
          min="0"
          max={duration()}
          step="0.1"
          value={time()}
          disabled={duration() <= 0}
          onInput={(event) => {
            if (video) video.currentTime = Number(event.currentTarget.value);
          }}
        />
        <span class="media-viewer__time eden-text-sm eden-text-secondary">
          {formatTime(duration())}
        </span>
        <button
          type="button"
          class="eden-btn eden-btn-ghost eden-btn-square"
          classList={{ "media-viewer__toggle--on": props.loop }}
          aria-label={t("mediaViewer.loop")}
          aria-pressed={props.loop}
          title={t("mediaViewer.loop")}
          onClick={() => props.onToggleLoop()}
        >
          <FiRepeat />
        </button>
        <button
          type="button"
          class="eden-btn eden-btn-ghost eden-btn-square"
          aria-label={
            silent() ? t("mediaViewer.unmute") : t("mediaViewer.mute")
          }
          title={silent() ? t("mediaViewer.unmute") : t("mediaViewer.mute")}
          onClick={() => props.onToggleMute()}
        >
          <Show when={silent()} fallback={<FiVolume2 />}>
            <FiVolumeX />
          </Show>
        </button>
        <input
          type="range"
          class="eden-range-input media-viewer__volume"
          aria-label={t("mediaViewer.volume")}
          min="0"
          max="1"
          step="0.05"
          value={props.muted ? 0 : props.volume}
          onInput={(event) =>
            props.onVolumeInput(Number(event.currentTarget.value))
          }
        />
      </div>
    </div>
  );
}
