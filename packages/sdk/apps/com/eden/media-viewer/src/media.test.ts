import { describe, expect, it } from "vitest";
import {
  formatTime,
  getMediaKind,
  getParentPath,
  joinPath,
  listMediaFiles,
  sameLocation,
  seekTarget,
} from "./media";

describe("media files", () => {
  it("recognizes pictures and videos by extension, ignoring case", () => {
    expect(getMediaKind("Holiday.JPG")).toBe("image");
    expect(getMediaKind("logo.svg")).toBe("image");
    expect(getMediaKind("clip.webm")).toBe("video");
    expect(getMediaKind("movie.MKV")).toBe("video");
    expect(getMediaKind("notes.txt")).toBeUndefined();
    expect(getMediaKind("png")).toBeUndefined();
    expect(getMediaKind(".png")).toBeUndefined();
  });

  it("lists supported files of a folder in natural order", () => {
    expect(
      listMediaFiles([
        "img10.png",
        "readme.txt",
        "img2.png",
        "Img1.jpg",
        "clip.webm",
        "img2.PNG",
      ]),
    ).toEqual(["clip.webm", "Img1.jpg", "img2.PNG", "img2.png", "img10.png"]);
  });

  it("joins and splits folder paths", () => {
    expect(getParentPath("/Pictures/a.png")).toBe("/Pictures");
    expect(getParentPath("/a.png")).toBe("/");
    expect(joinPath("/", "a.png")).toBe("/a.png");
    expect(joinPath("/Pictures", "a.png")).toBe("/Pictures/a.png");
  });

  it("formats playback times", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(65.9)).toBe("1:05");
    expect(formatTime(3725)).toBe("1:02:05");
    expect(formatTime(Number.NaN)).toBe("0:00");
  });

  it("compares locations by volume and path", () => {
    const home = { volume: "home", path: "/Pictures" };
    expect(sameLocation(home, { volume: "home", path: "/Pictures" })).toBe(
      true,
    );
    expect(sameLocation(home, { volume: "usb", path: "/Pictures" })).toBe(
      false,
    );
    expect(sameLocation(home, undefined)).toBe(false);
  });

  it("keeps seeks within a video of known length", () => {
    expect(seekTarget(10, 5, 60)).toBe(15);
    expect(seekTarget(58, 5, 60)).toBe(60);
    expect(seekTarget(2, -5, 60)).toBe(0);
    expect(seekTarget(0, 5, Number.NaN)).toBeUndefined();
    expect(seekTarget(0, 5, Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(seekTarget(0, 5, 0)).toBeUndefined();
  });
});
