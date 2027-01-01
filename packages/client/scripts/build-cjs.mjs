import { writeFile } from "node:fs/promises";
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  outfile: "dist/index.cjs",
  bundle: true,
  platform: "neutral",
  format: "cjs",
  target: "es2022",
  sourcemap: true,
});
// Both module formats expose the same declarations, including the
// hand-written helpers beside the generated namespaces.
await writeFile("dist/index.d.cts", 'export * from "./index.js";\n');
