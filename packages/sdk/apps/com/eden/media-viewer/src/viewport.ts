export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * How an image is scaled. `auto` fits large images and keeps small images at
 * their natural size; `fit` always fills the window; `manual` uses `scale`.
 */
export type ScaleMode = "auto" | "fit" | "manual";

export interface ImageViewState {
  mode: ScaleMode;
  /** Scale relative to the natural image size, used in `manual` mode. */
  scale: number;
  rotation: number;
  offset: Point;
}

export const MAX_SCALE = 32;
export const ZOOM_STEP = 1.25;

export const initialViewState = (): ImageViewState => ({
  mode: "auto",
  scale: 1,
  rotation: 0,
  offset: { x: 0, y: 0 },
});

function rotatedSize(image: Size, rotation: number): Size {
  return rotation % 180 === 0
    ? image
    : { width: image.height, height: image.width };
}

/** The scale that makes the rotated image fill the container. */
export function containScale(image: Size, container: Size, rotation: number) {
  const size = rotatedSize(image, rotation);
  if (size.width <= 0 || size.height <= 0) return 1;
  return Math.min(container.width / size.width, container.height / size.height);
}

export function effectiveScale(
  state: ImageViewState,
  image: Size,
  container: Size,
): number {
  const contain = containScale(image, container, state.rotation);
  if (state.mode === "fit") return contain;
  if (state.mode === "auto") return Math.min(1, contain);
  return state.scale;
}

/** Smallest allowed scale: a quarter of the size that fits the window. */
export function minScale(image: Size, container: Size, rotation: number) {
  return Math.min(1, containScale(image, container, rotation)) / 4;
}

export function isActualSize(
  state: ImageViewState,
  image: Size,
  container: Size,
): boolean {
  return Math.abs(effectiveScale(state, image, container) - 1) < 1e-6;
}

/** Keeps the image from moving further than its edges allow. */
export function clampOffset(
  offset: Point,
  image: Size,
  container: Size,
  rotation: number,
  scale: number,
): Point {
  const size = rotatedSize(image, rotation);
  const maxX = Math.max(0, (size.width * scale - container.width) / 2);
  const maxY = Math.max(0, (size.height * scale - container.height) / 2);
  // `|| 0` turns -0 into 0.
  return {
    x: Math.min(maxX, Math.max(-maxX, offset.x)) || 0,
    y: Math.min(maxY, Math.max(-maxY, offset.y)) || 0,
  };
}

/**
 * Changes the scale and keeps the image point under `anchor` in place.
 * `anchor` is relative to the container centre.
 */
export function zoomAt(
  state: ImageViewState,
  nextScale: number,
  anchor: Point,
  image: Size,
  container: Size,
): ImageViewState {
  const current = effectiveScale(state, image, container);
  const scale = Math.min(
    MAX_SCALE,
    Math.max(minScale(image, container, state.rotation), nextScale),
  );
  const ratio = scale / current;
  const offset = {
    x: anchor.x - (anchor.x - state.offset.x) * ratio,
    y: anchor.y - (anchor.y - state.offset.y) * ratio,
  };
  return {
    ...state,
    mode: "manual",
    scale,
    offset: clampOffset(offset, image, container, state.rotation, scale),
  };
}

export function panBy(
  state: ImageViewState,
  delta: Point,
  image: Size,
  container: Size,
): ImageViewState {
  return {
    ...state,
    offset: clampOffset(
      { x: state.offset.x + delta.x, y: state.offset.y + delta.y },
      image,
      container,
      state.rotation,
      effectiveScale(state, image, container),
    ),
  };
}

export const fitToWindow = (state: ImageViewState): ImageViewState => ({
  ...state,
  mode: "fit",
  offset: { x: 0, y: 0 },
});

export const actualSize = (state: ImageViewState): ImageViewState => ({
  ...state,
  mode: "manual",
  scale: 1,
  offset: { x: 0, y: 0 },
});

/** Turns the view 90° clockwise (1) or counter-clockwise (-1). */
export const rotate = (
  state: ImageViewState,
  direction: 1 | -1,
): ImageViewState => ({
  ...state,
  rotation: (state.rotation + direction * 90 + 360) % 360,
  offset: { x: 0, y: 0 },
});

export interface WheelInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
}

/**
 * Whether a wheel event zooms or pans. Trackpad pinches arrive with ctrlKey.
 * Mouse wheels move in lines or in large vertical pixel steps; trackpad
 * scrolling moves in small pixel steps, often with a horizontal part.
 */
export function classifyWheel(event: WheelInput): "zoom" | "pan" {
  if (event.ctrlKey || event.metaKey) return "zoom";
  if (event.deltaMode !== 0) return "zoom";
  if (event.deltaX !== 0) return "pan";
  return Math.abs(event.deltaY) >= 50 ? "zoom" : "pan";
}

/** Scale factor for a zooming wheel event. */
export function wheelZoomFactor(event: WheelInput): number {
  if (event.deltaY === 0) return 1;
  // Pinches report small continuous steps; wheels zoom one step per notch.
  if (event.ctrlKey && event.deltaMode === 0 && Math.abs(event.deltaY) < 50)
    return Math.exp(-event.deltaY * 0.01);
  return event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
}
