import { describe, expect, it } from "vitest";
import {
  formatTime,
  getMediaKind,
  getParentPath,
  joinPath,
  listMediaFiles,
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
});
