import { describe, expect, it } from "vitest";
import {
  clampOffset,
  fitScale,
  initialViewState,
  MAX_ZOOM,
  zoomAt,
} from "./viewport";

const image = { width: 2000, height: 1000 };
const container = { width: 1000, height: 1000 };

describe("image viewport", () => {
  it("fits large images and keeps small images at natural size", () => {
    expect(fitScale(image, container, 0)).toBe(0.5);
    expect(fitScale(image, container, 90)).toBe(0.5);
    expect(fitScale(image, { width: 1000, height: 400 }, 90)).toBe(0.2);
    expect(fitScale({ width: 100, height: 50 }, container, 0)).toBe(1);
  });

  it("keeps the image edges from moving inside the window", () => {
    expect(clampOffset({ x: 900, y: -900 }, image, container, 0, 1)).toEqual({
      x: 500,
      y: 0,
    });
    expect(clampOffset({ x: 10, y: 10 }, image, container, 0, 0.5)).toEqual({
      x: 0,
      y: 0,
    });
  });

  it("zooms around the anchor point and stays within limits", () => {
    const zoomed = zoomAt(
      initialViewState(),
      2,
      { x: 200, y: 0 },
      image,
      container,
    );
    // The image point under the anchor stays under the anchor.
    expect(zoomed).toMatchObject({ zoom: 2, offset: { x: -200, y: 0 } });

    expect(
      zoomAt(initialViewState(), 1000, { x: 0, y: 0 }, image, container).zoom,
    ).toBe(MAX_ZOOM);
    expect(zoomAt(zoomed, 0.1, { x: 0, y: 0 }, image, container)).toMatchObject(
      { zoom: 1, offset: { x: 0, y: 0 } },
    );
  });
});
