export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** View state of an image. `zoom` is relative to the fit-to-window scale. */
export interface ImageViewState {
  zoom: number;
  rotation: number;
  offset: Point;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 32;
export const ZOOM_STEP = 1.25;

export const initialViewState = (): ImageViewState => ({
  zoom: 1,
  rotation: 0,
  offset: { x: 0, y: 0 },
});

function rotatedSize(image: Size, rotation: number): Size {
  return rotation % 180 === 0
    ? image
    : { width: image.height, height: image.width };
}

/**
 * The scale that fits the rotated image in the container. Small images keep
 * their natural size.
 */
export function fitScale(image: Size, container: Size, rotation: number) {
  const size = rotatedSize(image, rotation);
  if (size.width <= 0 || size.height <= 0) return 1;
  return Math.min(
    1,
    container.width / size.width,
    container.height / size.height,
  );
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
 * Changes the zoom and keeps the image point under `anchor` in place.
 * `anchor` is relative to the container centre.
 */
export function zoomAt(
  state: ImageViewState,
  nextZoom: number,
  anchor: Point,
  image: Size,
  container: Size,
): ImageViewState {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
  const ratio = zoom / state.zoom;
  const offset = {
    x: anchor.x - (anchor.x - state.offset.x) * ratio,
    y: anchor.y - (anchor.y - state.offset.y) * ratio,
  };
  const scale = fitScale(image, container, state.rotation) * zoom;
  return {
    ...state,
    zoom,
    offset: clampOffset(offset, image, container, state.rotation, scale),
  };
}
