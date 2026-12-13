import { FiPause, FiPlay, FiVolume2, FiVolumeX } from "solid-icons/fi";
import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { t } from "./i18n";
import { formatTime, seekTarget } from "./media";

export interface VideoControls {
  togglePlay(): void;
  seekBy(seconds: number): void;
  toggleMute(): void;
}

interface VideoViewProps {
  url: string;
  ref: (controls: VideoControls) => void;
  onError: (url: string) => void;
}

export function VideoView(props: VideoViewProps) {
  let video: HTMLVideoElement | undefined;
  const [playing, setPlaying] = createSignal(false);
  const [time, setTime] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [volume, setVolume] = createSignal(1);
  const [muted, setMuted] = createSignal(false);
  // The volume that unmuting restores.
  let audibleVolume = 1;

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
      const time = seekTarget(video.currentTime, seconds, duration());
      if (time !== undefined) video.currentTime = time;
    },
    toggleMute: () => {
      if (!video) return;
      if (video.muted || video.volume === 0) {
        if (video.volume === 0) video.volume = audibleVolume;
        video.muted = false;
      } else {
        video.muted = true;
      }
    },
  };

  onMount(() => {
    props.ref(controls);
    onCleanup(() => {
      // Stop loading before the app closes the file handle.
      if (!video) return;
      video.pause();
      video.removeAttribute("src");
      video.load();
    });
  });

  return (
    <div class="media-viewer__video eden-flex-col">
      {/* biome-ignore lint/a11y/useMediaCaption: local video files do not come with caption tracks. */}
      <video
        ref={video}
        class="media-viewer__video-element"
        src={props.url}
        autoplay
        playsinline
        onClick={() => controls.togglePlay()}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={updateDuration}
        onDurationChange={updateDuration}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onError={() => props.onError(props.url)}
      />
      <div class="media-viewer__controls eden-flex eden-items-center eden-gap-sm eden-p-xs eden-surface-secondary">
        <button
          type="button"
          class="eden-btn eden-btn-ghost eden-btn-square"
          aria-label={
            playing() ? t("mediaViewer.pause") : t("mediaViewer.play")
          }
          title={playing() ? t("mediaViewer.pause") : t("mediaViewer.play")}
          onClick={() => controls.togglePlay()}
        >
          <Show when={playing()} fallback={<FiPlay />}>
            <FiPause />
          </Show>
        </button>
        <span class="media-viewer__time eden-text-sm">
          {formatTime(time())}
        </span>
        <input
          type="range"
          class="eden-range-input"
          aria-label={t("mediaViewer.seek")}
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
          aria-label={muted() ? t("mediaViewer.unmute") : t("mediaViewer.mute")}
          title={muted() ? t("mediaViewer.unmute") : t("mediaViewer.mute")}
          onClick={() => controls.toggleMute()}
        >
          <Show when={muted() || volume() === 0} fallback={<FiVolume2 />}>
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
          value={muted() ? 0 : volume()}
          onInput={(event) => {
            if (!video) return;
            video.volume = Number(event.currentTarget.value);
            if (video.volume > 0) audibleVolume = video.volume;
            video.muted = video.volume === 0;
          }}
        />
      </div>
    </div>
  );
}
