import { createMemo, createSignal, onCleanup, onMount } from "solid-js";
import {
  clampOffset,
  fitScale,
  type ImageViewState,
  initialViewState,
  type Point,
  type Size,
  ZOOM_STEP,
  zoomAt,
} from "./viewport";

export interface ImageControls {
  /** Displayed size relative to the natural image size, in percent. */
  zoomPercent(): number;
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  rotate(): void;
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
  const pointers = new Map<number, Point>();
  let gesture:
    | { kind: "pan"; start: Point; offset: Point }
    | { kind: "pinch"; distance: number; zoom: number }
    | undefined;

  const scale = createMemo(
    () => fitScale(natural(), bounds(), view().rotation) * view().zoom,
  );
  const offset = createMemo(() =>
    clampOffset(view().offset, natural(), bounds(), view().rotation, scale()),
  );

  const relativeToCentre = (clientX: number, clientY: number): Point => {
    const rect = container?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clientX - rect.left - rect.width / 2,
      y: clientY - rect.top - rect.height / 2,
    };
  };

  const zoomTo = (zoom: number, anchor: Point = { x: 0, y: 0 }) => {
    setView((state) =>
      zoomAt({ ...state, offset: offset() }, zoom, anchor, natural(), bounds()),
    );
  };

  const controls: ImageControls = {
    zoomPercent: () => Math.round(scale() * 100),
    zoomIn: () => zoomTo(view().zoom * ZOOM_STEP),
    zoomOut: () => zoomTo(view().zoom / ZOOM_STEP),
    fit: () => {
      setView((state) => ({ ...initialViewState(), rotation: state.rotation }));
    },
    rotate: () => {
      setView((state) => ({
        ...initialViewState(),
        rotation: (state.rotation + 90) % 360,
      }));
    },
  };

  const handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    // Trackpad pinches arrive as wheel events with ctrlKey set.
    const speed = event.ctrlKey ? 0.01 : 0.002;
    zoomTo(
      view().zoom * Math.exp(-event.deltaY * speed),
      relativeToCentre(event.clientX, event.clientY),
    );
  };

  const pinchState = () => {
    const [a, b] = [...pointers.values()];
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      centre: relativeToCentre((a.x + b.x) / 2, (a.y + b.y) / 2),
    };
  };

  const handlePointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    container?.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      gesture = {
        kind: "pinch",
        distance: pinchState().distance,
        zoom: view().zoom,
      };
    } else if (pointers.size === 1) {
      gesture = {
        kind: "pan",
        start: { x: event.clientX, y: event.clientY },
        offset: offset(),
      };
    }
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (gesture?.kind === "pinch" && pointers.size === 2) {
      const { distance, centre } = pinchState();
      if (gesture.distance > 0)
        zoomTo((gesture.zoom * distance) / gesture.distance, centre);
    } else if (gesture?.kind === "pan" && view().zoom > 1) {
      const { start, offset: from } = gesture;
      setView((state) => ({
        ...state,
        offset: {
          x: from.x + event.clientX - start.x,
          y: from.y + event.clientY - start.y,
        },
      }));
    }
  };

  const handlePointerEnd = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    const [remaining] = [...pointers.values()];
    gesture = remaining
      ? { kind: "pan", start: remaining, offset: offset() }
      : undefined;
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
      classList={{ "media-viewer__image--zoomed": view().zoom > 1 }}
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
          visibility: natural().width > 0 ? "visible" : "hidden",
          width: `${natural().width}px`,
          height: `${natural().height}px`,
          transform: `translate(-50%, -50%) translate(${offset().x}px, ${offset().y}px) rotate(${view().rotation}deg) scale(${scale()})`,
        }}
        onLoad={(event) => {
          const loaded = event.currentTarget;
          // SVG files without an intrinsic size report zero; use a default.
          setNatural({
            width: loaded.naturalWidth || 512,
            height: loaded.naturalHeight || 512,
          });
        }}
        onError={() => props.onError(props.url)}
      />
    </div>
  );
}
