import * as Effect from "effect/Effect";
import { panelDefinition } from "../../../../../tests/support/settings/panels";
import {
  cloneAndValidatePanelDefinition,
  validatePanelProvider,
} from "./definition";

describe("settings panel definitions and providers", () => {
  it("strictly validates definitions and providers", () => {
    expect(() =>
      cloneAndValidatePanelDefinition(panelDefinition({ id: "bad id" })),
    ).toThrow("Invalid");
    expect(() =>
      cloneAndValidatePanelDefinition({
        ...panelDefinition(),
        extra: true,
      } as never),
    ).toThrow("definition");
    expect(() =>
      cloneAndValidatePanelDefinition(
        panelDefinition({ actions: [{ id: "write", grant: "write" }] }),
      ),
    ).toThrow("requires a label");
    expect(() =>
      validatePanelProvider(panelDefinition({ actions: [{ id: "button" }] }), {
        load: () => Effect.succeed({ sections: [] }),
      }),
    ).toThrow("missing action");
  });

  it("accepts only an inline image as a panel banner", () => {
    const withBanner = (src: string) =>
      cloneAndValidatePanelDefinition(
        panelDefinition({ banner: { src, alt: "Acme" } }),
      );
    expect(() =>
      withBanner(
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E",
      ),
    ).not.toThrow();
    expect(() =>
      withBanner("data:image/png;base64,iVBORw0KGgo="),
    ).not.toThrow();
    for (const src of [
      "https://example.com/logo.svg",
      "file:///etc/eden/logo.png",
      "data:text/html,<script>alert(1)</script>",
      " data:image/png;base64,iVBORw0KGgo=",
    ])
      expect(() => withBanner(src)).toThrow("banner.src");
  });
});
