import * as v from "valibot";
import { command, defineController } from "../../core/controllers/controller";
import type { InputSources } from "./service";

/** The longest icon path, in characters. */
export const ICON_PATH_LIMIT = 4096;

const text = v.pipe(v.string(), v.minLength(1), v.maxLength(120));
const keyId = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(64),
  v.regex(/^\S(?:.*\S)?$/, "A key ID has no space at the start or end"),
);
const unit = v.pipe(v.number(), v.finite());
const size = v.pipe(v.number(), v.finite(), v.gtValue(0));
// SVG path data only: commands, numbers, and separators, never markup.
const iconPath = v.pipe(
  v.string(),
  v.maxLength(ICON_PATH_LIMIT),
  v.regex(
    /^\s*[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]*$/,
    "An icon path is SVG path data that starts with a move command",
  ),
);

export function createInputController(sources: InputSources) {
  return defineController("input", {
    commands: {
      /**
       * Start an input source, or replace all keys of the app's source with
       * the same ID. Keys held on the earlier key set are released.
       */
      "register-source": command({
        permission: "source",
        input: v.object({
          id: v.pipe(
            v.string(),
            v.maxLength(64),
            v.regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, "Invalid source ID"),
          ),
          label: text,
          keys: v.pipe(
            v.array(
              v.object({
                id: keyId,
                label: text,
                iconPath: v.optional(iconPath),
                rect: v.optional(
                  v.object({ x: unit, y: unit, w: size, h: size }),
                ),
              }),
            ),
            v.maxLength(512),
          ),
        }),
        handle: (input, caller) => sources.register(input, caller),
      }),
      /** Report a press or release of a key of the app's source. */
      report: command({
        permission: "source",
        input: v.object({
          source: v.pipe(v.string(), v.minLength(1)),
          key: v.pipe(v.string(), v.minLength(1)),
          edge: v.picklist(["press", "release"]),
        }),
        handle: ({ source, key, edge }, caller) =>
          sources.report(source, key, edge, caller),
      }),
    },
  });
}
