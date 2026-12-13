import { byteRangeResponse, selectByteRange } from "./byte-ranges";

describe("byte ranges", () => {
  it.each([
    ["bytes=0-9", { kind: "partial", start: 0, end: 9 }],
    ["bytes=10-", { kind: "partial", start: 10, end: 99 }],
    ["bytes=-5", { kind: "partial", start: 95, end: 99 }],
    ["bytes=-500", { kind: "partial", start: 0, end: 99 }],
    ["bytes=90-500", { kind: "partial", start: 90, end: 99 }],
    ["BYTES = 1 - 2", { kind: "partial", start: 1, end: 2 }],
    ["bytes=99-99", { kind: "partial", start: 99, end: 99 }],
  ] as const)("selects %s", (header, expected) => {
    expect(selectByteRange(header, 100)).toEqual(expected);
  });

  it.each([
    ["bytes=100-"],
    ["bytes=100-200"],
    ["bytes=-0"],
    ["bytes=99999999999999999999-"],
  ])("refuses unsatisfiable %s", (header) => {
    expect(selectByteRange(header, 100)).toEqual({ kind: "unsatisfiable" });
  });

  it.each([
    [undefined],
    [""],
    ["bytes=5-2"],
    ["bytes=-"],
    ["bytes=0-1,4-5"],
    ["items=0-1"],
    ["bytes=a-b"],
  ])("ignores %s and selects the full resource", (header) => {
    expect(selectByteRange(header, 100)).toEqual({ kind: "full" });
  });

  it("cannot satisfy a range of an empty resource", () => {
    expect(selectByteRange("bytes=0-", 0)).toEqual({ kind: "unsatisfiable" });
    expect(selectByteRange("bytes=-1", 0)).toEqual({ kind: "unsatisfiable" });
    expect(selectByteRange(undefined, 0)).toEqual({ kind: "full" });
  });

  it("describes full, partial, and unsatisfiable responses", () => {
    expect(byteRangeResponse({ kind: "full" }, 100)).toEqual({
      status: 200,
      start: 0,
      length: 100,
      headers: { "Accept-Ranges": "bytes", "Content-Length": "100" },
    });
    expect(
      byteRangeResponse({ kind: "partial", start: 10, end: 19 }, 100),
    ).toEqual({
      status: 206,
      start: 10,
      length: 10,
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Length": "10",
        "Content-Range": "bytes 10-19/100",
      },
    });
    expect(byteRangeResponse({ kind: "unsatisfiable" }, 100)).toEqual({
      status: 416,
      start: 0,
      length: 0,
      headers: { "Accept-Ranges": "bytes", "Content-Range": "bytes */100" },
    });
  });
});
