import { expect, test } from "@playwright/test";
import { useElectronHost } from "../../../../../tests/electron/support/host.js";

const appId = "com.eden.settings";
type Fixture = typeof globalThis & { __sentAmounts: number[] };

test.describe("Settings number fields", () => {
  const getHost = useElectronHost({ apps: [appId] });

  test.beforeAll(async () => {
    // A host panel with one number input node that keeps what Settings sends.
    await getHost().electronApp?.evaluate(() => {
      const integration = globalThis as typeof globalThis & {
        __sentAmounts: number[];
        // biome-ignore lint/suspicious/noExplicitAny: The host fixture is untyped CommonJS.
        __edenIntegration: { eden: any; Effect: any };
      };
      const { eden, Effect } = integration.__edenIntegration;
      const sent: number[] = [];
      integration.__sentAmounts = sent;
      eden.settings.registerPanel(
        {
          id: "integration.field-rules",
          title: "Field rules",
          actions: [{ id: "set-amount", value: { type: "number" } }],
        },
        {
          load: () =>
            Effect.sync(() => ({
              sections: [
                {
                  id: "main",
                  nodes: [
                    {
                      kind: "input",
                      id: "amount",
                      input: "number",
                      label: "Amount",
                      value: sent.at(-1) ?? 2,
                      validation: { step: 0.01 },
                      action: { actionId: "set-amount" },
                    },
                  ],
                },
              ],
            })),
          actions: {
            "set-amount": ({ value }: { value: number }) =>
              Effect.sync(() => {
                sent.push(value);
              }),
          },
        },
      );
    });
  });

  test.afterEach(async () => {
    await getHost().executeHostCommand("process/stop", { appId });
  });

  test("sends number text as the operator types it", async () => {
    const sent = () =>
      getHost().electronApp?.evaluate(
        () => (globalThis as Fixture).__sentAmounts,
      );
    const page = await getHost().launchApp(appId);
    await page.getByRole("button", { name: "Field rules" }).click();
    const amount = page.getByLabel("Amount", { exact: true });
    await expect(amount).toHaveValue("2");

    const type = async (text: string) => {
      await amount.fill("");
      await amount.pressSequentially(text);
      await amount.blur();
    };

    await type("1.05");
    await expect.poll(sent).toEqual([1.05]);
    await expect(amount).toHaveValue("1.05");

    await type("-5");
    await expect.poll(sent).toEqual([1.05, -5]);
    await expect(amount).toHaveValue("-5");

    await type("1e");
    await expect(page.getByText("Enter a number.")).toBeVisible();
    expect(await sent()).toEqual([1.05, -5]);
  });
});
