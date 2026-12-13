import { describe, expect, it } from "vitest";
import {
  clampVolume,
  formatTime,
  getMediaKind,
  getMediaKindFromType,
  getParentPath,
  insertName,
  joinPath,
  listMediaFiles,
  neighbour,
  retainSkipped,
  sameLocation,
  seekTarget,
  visibleNames,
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

  it("finds the kind of files without a known extension from their type", () => {
    expect(getMediaKind("photo.apng")).toBe("image");
    expect(getMediaKindFromType("image/png")).toBe("image");
    expect(getMediaKindFromType("video/webm; codecs=vp8")).toBe("video");
    expect(getMediaKindFromType("application/octet-stream")).toBeUndefined();
    expect(getMediaKindFromType(null)).toBeUndefined();
  });

  it("leaves out hidden files and sidecars unless a hidden file is open", () => {
    const names = ["b.png", ".hidden.png", "._b.png", "a.png", "notes"];
    expect(listMediaFiles(names)).toEqual(["a.png", "b.png"]);
    expect(listMediaFiles(names, "notes")).toEqual(["a.png", "b.png", "notes"]);
    expect(listMediaFiles(names, ".hidden.png")).toEqual([
      ".hidden.png",
      "a.png",
      "b.png",
    ]);
    expect(listMediaFiles(names, "._b.png")).toContain("._b.png");
  });

  it("finds neighbours, also of a file that is no longer listed", () => {
    const names = ["1.png", "3.png", "5.png"];
    expect(neighbour(names, "3.png", 1)).toBe("5.png");
    expect(neighbour(names, "3.png", -1)).toBe("1.png");
    expect(neighbour(names, "5.png", 1)).toBeUndefined();
    expect(neighbour(names, "4.png", 1)).toBe("5.png");
    expect(neighbour(names, "4.png", -1)).toBe("3.png");
    expect(neighbour(names, "9.png", 1)).toBeUndefined();
    expect(neighbour(names, "0.png", -1)).toBeUndefined();
  });

  it("keeps volumes between silent and full", () => {
    expect(clampVolume(1.2)).toBe(1);
    expect(clampVolume(-0.1)).toBe(0);
    expect(clampVolume(0.30000000000000004)).toBe(0.3);
  });

  it("leaves out folders and skipped files from a listing", () => {
    const isFile = new Map([
      ["a.png", true],
      ["b.jpg", false],
    ]);
    expect(
      visibleNames(
        ["a.png", "b.jpg", "c.png", "d.png"],
        isFile,
        new Set(["d.png"]),
      ),
    ).toEqual(["a.png", "c.png"]);
  });

  it("lists a skipped file again after it was removed from the folder", () => {
    const skipped = new Set(["gone.png", "broken.png"]);
    expect([...retainSkipped(skipped, ["broken.png", "c.png"])]).toEqual([
      "broken.png",
    ]);
  });

  it("adds an opened file to a listing in natural order", () => {
    expect(insertName(["img2.png", "img10.png"], ".img3.png")).toEqual([
      ".img3.png",
      "img2.png",
      "img10.png",
    ]);
    expect(insertName(["img2.png"], "img2.png")).toEqual(["img2.png"]);
    expect(insertName(["a.png", "c.png"], "b")).toEqual([
      "a.png",
      "b",
      "c.png",
    ]);
  });
});
