import { createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import { t } from "./i18n";
import { useDelayed } from "./useDelayed";
import {
  actualSize,
  clampOffset,
  classifyWheel,
  effectiveScale,
  fitToWindow,
  type ImageViewState,
  initialViewState,
  isActualSize,
  type Point,
  panBy,
  rotate,
  type Size,
  wheelZoomFactor,
  ZOOM_STEP,
  zoomAt,
} from "./viewport";

export interface ImageControls {
  /** Displayed size relative to the natural image size, in percent. */
  zoomPercent(): number;
  isActualSize(): boolean;
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  actualSize(): void;
  /** Switches between actual size and fit to window. */
  toggleActualSize(): void;
  rotate(direction: 1 | -1): void;
}

interface ImageViewProps {
  url: string;
  name: string;
  ref: (controls: ImageControls) => void;
  onError: (url: string) => void;
}

export function ImageView(props: ImageViewProps) {
  let container: HTMLDivElement | undefined;
  let image: HTMLImageElement | undefined;
  const [natural, setNatural] = createSignal<Size>({ width: 0, height: 0 });
  const [bounds, setBounds] = createSignal<Size>({ width: 0, height: 0 });
  const [view, setView] = createSignal<ImageViewState>(initialViewState());
  const loaded = () => natural().width > 0;
  const showSpinner = useDelayed(() => !loaded());
  const pointers = new Map<number, Point>();
  let gesture:
    | { kind: "pan"; last: Point }
    | { kind: "pinch"; distance: number; scale: number }
    | undefined;

  const scale = createMemo(() => effectiveScale(view(), natural(), bounds()));
  const offset = createMemo(() =>
    clampOffset(view().offset, natural(), bounds(), view().rotation, scale()),
  );
  const pannable = () => {
    const size =
      view().rotation % 180 === 0
        ? natural()
        : { width: natural().height, height: natural().width };
    return (
      size.width * scale() > bounds().width + 0.5 ||
      size.height * scale() > bounds().height + 0.5
    );
  };

  const relativeToCentre = (clientX: number, clientY: number): Point => {
    const rect = container?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clientX - rect.left - rect.width / 2,
      y: clientY - rect.top - rect.height / 2,
    };
  };

  const update = (change: (state: ImageViewState) => ImageViewState) => {
    if (!loaded()) return;
    setView((state) => change({ ...state, offset: offset() }));
  };

  const zoomTo = (next: number, anchor: Point = { x: 0, y: 0 }) =>
    update((state) => zoomAt(state, next, anchor, natural(), bounds()));

  const controls: ImageControls = {
    zoomPercent: () => Math.round(scale() * 100),
    isActualSize: () => isActualSize(view(), natural(), bounds()),
    zoomIn: () => zoomTo(scale() * ZOOM_STEP),
    zoomOut: () => zoomTo(scale() / ZOOM_STEP),
    fit: () => update(fitToWindow),
    actualSize: () => update(actualSize),
    toggleActualSize: () =>
      update(controls.isActualSize() ? fitToWindow : actualSize),
    rotate: (direction) => update((state) => rotate(state, direction)),
  };

  const handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    if (classifyWheel(event) === "zoom") {
      zoomTo(
        scale() * wheelZoomFactor(event),
        relativeToCentre(event.clientX, event.clientY),
      );
    } else if (pannable()) {
      update((state) =>
        panBy(
          state,
          { x: -event.deltaX, y: -event.deltaY },
          natural(),
          bounds(),
        ),
      );
    }
  };

  const pinchState = () => {
    const [a, b] = [...pointers.values()];
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      centre: relativeToCentre((a.x + b.x) / 2, (a.y + b.y) / 2),
    };
  };

  const startPinch = () => {
    gesture = {
      kind: "pinch",
      distance: pinchState().distance,
      scale: scale(),
    };
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    container?.setPointerCapture(event.pointerId);
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    // More fingers do not change a pinch; it follows the first two.
    if (pointers.size === 1) gesture = { kind: "pan", last: point };
    else if (pointers.size === 2) startPinch();
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    if (gesture?.kind === "pinch" && pointers.size >= 2) {
      const { distance, centre } = pinchState();
      if (gesture.distance > 0)
        zoomTo((gesture.scale * distance) / gesture.distance, centre);
    } else if (gesture?.kind === "pan") {
      const { last } = gesture;
      gesture = { kind: "pan", last: point };
      if (pannable())
        update((state) =>
          panBy(
            state,
            { x: point.x - last.x, y: point.y - last.y },
            natural(),
            bounds(),
          ),
        );
    }
  };

  const handlePointerEnd = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    const [remaining] = [...pointers.values()];
    if (pointers.size >= 2) startPinch();
    else gesture = remaining ? { kind: "pan", last: remaining } : undefined;
  };

  onMount(() => {
    props.ref(controls);
    if (!container) return;
    container.addEventListener("wheel", handleWheel, { passive: false });
    const observer = new ResizeObserver(([entry]) => {
      setBounds({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    observer.observe(container);
    onCleanup(() => {
      // Stop loading before the app closes the file handle.
      image?.removeAttribute("src");
      observer.disconnect();
      container?.removeEventListener("wheel", handleWheel);
    });
  });

  return (
    <div
      ref={container}
      class="media-viewer__image"
      classList={{ "media-viewer__image--pannable": pannable() }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
    >
      <img
        ref={image}
        src={props.url}
        alt={props.name}
        draggable={false}
        style={{
          visibility: loaded() ? "visible" : "hidden",
          width: `${natural().width}px`,
          height: `${natural().height}px`,
          transform: `translate(-50%, -50%) translate(${offset().x}px, ${offset().y}px) rotate(${view().rotation}deg) scale(${scale()})`,
          "image-rendering": scale() >= 3 ? "pixelated" : "auto",
        }}
        onLoad={(event) => {
          const target = event.currentTarget;
          // SVG files without an intrinsic size report zero; use a default.
          setNatural({
            width: target.naturalWidth || 512,
            height: target.naturalHeight || 512,
          });
        }}
        onError={() => props.onError(props.url)}
      />
      <Show when={showSpinner()}>
        <div
          class="media-viewer__spinner eden-spinner"
          role="status"
          aria-label={t("common.loading")}
        />
      </Show>
    </div>
  );
}
