import { fileIconUrl } from "./file-icon";

function png(width: number, height: number): Buffer {
  const start = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const size = Buffer.alloc(8);
  size.writeUInt32BE(width, 0);
  size.writeUInt32BE(height, 4);
  return Buffer.concat([start, size]);
}
const svg = (body: string) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`);

it("shows ordinary icons, by content", () => {
  expect(fileIconUrl(png(512, 512))).toMatch(/^data:image\/png;/);
  expect(
    fileIconUrl(
      svg(
        '<!-- a shadow --><defs><filter id="s"><feDropShadow/></filter></defs><path d="M0 0h9"/>',
      ),
    ),
  ).toMatch(/^data:image\/svg\+xml;/);
});

it("shows an icon that clips its drawing", () => {
  expect(
    fileIconUrl(
      svg(
        '<clipPath id="c"><rect width="9" height="9"/></clipPath><g clip-path="url(#c)"><path d="M0 0h9"/></g>',
      ),
    ),
  ).toMatch(/^data:image\/svg\+xml;/);
});

it.each([
  ["a PNG that unpacks to a gigabyte", png(16_000, 16_000)],
  ["a PNG that is wide only", png(100_000, 1)],
  ["an image inside an SVG", svg('<image href="data:image/png;base64,AA"/>')],
  ["an SVG that repeats itself", svg('<g id="a"/><use href="#a"/>')],
  [
    "an embedded document",
    svg('<path fill="url(&#100;ata:image/svg+xml,x)"/>'),
  ],
  [
    "a reference to another file",
    svg('<g clip-path="url(https://example.com/a.svg#c)"/>'),
  ],
  [
    "clips that multiply each other",
    svg(
      Array.from(
        { length: 20 },
        (_, i) =>
          `<clipPath id="c${i + 1}">${`<path clip-path="url(#c${i})"/>`.repeat(9)}</clipPath>`,
      ).join(""),
    ),
  ],
  ["another format", Buffer.from("GIF89a")],
])("refuses %s", (_name, content) => {
  expect(fileIconUrl(content)).toBeUndefined();
});
