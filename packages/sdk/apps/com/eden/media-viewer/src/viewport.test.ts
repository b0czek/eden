import { describe, expect, it } from "vitest";
import {
  actualSize,
  clampOffset,
  classifyWheel,
  containScale,
  effectiveScale,
  fitToWindow,
  initialViewState,
  isActualSize,
  MAX_SCALE,
  panBy,
  rotate,
  wheelZoomFactor,
  ZOOM_STEP,
  zoomAt,
} from "./viewport";

const image = { width: 2000, height: 1000 };
const small = { width: 100, height: 50 };
const container = { width: 1000, height: 1000 };
const wheel = (input: Partial<Parameters<typeof classifyWheel>[0]>) => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  ...input,
});

describe("image scale", () => {
  it("fits large images and keeps small images at natural size by default", () => {
    const state = initialViewState();
    expect(effectiveScale(state, image, container)).toBe(0.5);
    expect(effectiveScale(state, small, container)).toBe(1);
    expect(containScale(image, { width: 1000, height: 400 }, 90)).toBe(0.2);
  });

  it("switches between fit to window and actual size", () => {
    const fitted = fitToWindow(initialViewState());
    // Fit fills the window, also with a small image.
    expect(effectiveScale(fitted, small, container)).toBe(10);
    const actual = actualSize(fitted);
    expect(effectiveScale(actual, image, container)).toBe(1);
    expect(isActualSize(actual, image, container)).toBe(true);
    expect(isActualSize(fitted, image, container)).toBe(false);
  });

  it("rotates both ways and keeps the scale mode", () => {
    expect(rotate(initialViewState(), 1).rotation).toBe(90);
    expect(rotate(initialViewState(), -1).rotation).toBe(270);
    expect(rotate(fitToWindow(initialViewState()), -1).mode).toBe("fit");
  });
});

describe("zoom and pan", () => {
  it("keeps the image point under the cursor in place", () => {
    const zoomed = zoomAt(
      initialViewState(),
      1,
      { x: 200, y: 100 },
      image,
      container,
    );
    // From 0.5 to 1 the cursor point keeps its place horizontally. The
    // image is only as high as the window, so it stays centred vertically.
    expect(zoomed).toMatchObject({
      mode: "manual",
      scale: 1,
      offset: { x: -200, y: 0 },
    });
  });

  it("zooms below fit down to a quarter of the fitted size, and up to the limit", () => {
    const state = initialViewState();
    expect(zoomAt(state, 0.01, { x: 0, y: 0 }, image, container).scale).toBe(
      0.125,
    );
    expect(zoomAt(state, 1000, { x: 0, y: 0 }, image, container).scale).toBe(
      MAX_SCALE,
    );
    expect(
      zoomAt(state, 0.25, { x: 300, y: 0 }, image, container).offset,
    ).toEqual({ x: 0, y: 0 });
  });

  it("pans within the image edges", () => {
    const zoomed = actualSize(initialViewState());
    expect(panBy(zoomed, { x: 900, y: 50 }, image, container).offset).toEqual({
      x: 500,
      y: 0,
    });
    expect(clampOffset({ x: 10, y: 10 }, image, container, 0, 0.5)).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe("wheel input", () => {
  it("zooms on pinches and mouse wheels and pans on trackpad scrolling", () => {
    expect(classifyWheel(wheel({ deltaY: -3, ctrlKey: true }))).toBe("zoom");
    expect(classifyWheel(wheel({ deltaY: 3, metaKey: true }))).toBe("zoom");
    expect(classifyWheel(wheel({ deltaY: 3, deltaMode: 1 }))).toBe("zoom");
    expect(classifyWheel(wheel({ deltaY: 100 }))).toBe("zoom");
    expect(classifyWheel(wheel({ deltaY: 12 }))).toBe("pan");
    expect(classifyWheel(wheel({ deltaX: 4, deltaY: 60 }))).toBe("pan");
  });

  it("zooms one step per wheel notch and smoothly for pinches", () => {
    expect(wheelZoomFactor(wheel({ deltaY: -100 }))).toBe(ZOOM_STEP);
    expect(wheelZoomFactor(wheel({ deltaY: 100 }))).toBe(1 / ZOOM_STEP);
    expect(wheelZoomFactor(wheel({ deltaY: -10, ctrlKey: true }))).toBeCloseTo(
      Math.exp(0.1),
    );
  });
});
