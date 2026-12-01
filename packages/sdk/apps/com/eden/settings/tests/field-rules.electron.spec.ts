import { expect, test } from "@playwright/test";
import {
  type ElectronPage,
  useElectronHost,
} from "../../../../../tests/electron/support/host.js";

const appId = "com.eden.settings";

interface FieldRulesFixture {
  sent: unknown[];
  amount: number;
}

test.describe("Settings number fields", () => {
  const getHost = useElectronHost({ apps: [appId] });

  test.beforeAll(async () => {
    // A host panel with one number input node that keeps what Settings sends.
    await getHost().electronApp?.evaluate(() => {
      const integration = globalThis as typeof globalThis & {
        __edenIntegration: {
          // biome-ignore lint/suspicious/noExplicitAny: The host fixture is untyped CommonJS.
          eden: any;
          // biome-ignore lint/suspicious/noExplicitAny: The host fixture is untyped CommonJS.
          Effect: any;
        };
        __fieldRules: FieldRulesFixture;
      };
      const { eden, Effect } = integration.__edenIntegration;
      integration.__fieldRules = { sent: [], amount: 2 };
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
                      value: integration.__fieldRules.amount,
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
                integration.__fieldRules.amount = value;
                integration.__fieldRules.sent.push(value);
              }),
          },
        },
      );
    });
  });

  test.beforeEach(async () => {
    await getHost().electronApp?.evaluate(() => {
      const integration = globalThis as typeof globalThis & {
        __fieldRules: FieldRulesFixture;
      };
      integration.__fieldRules.sent = [];
      integration.__fieldRules.amount = 2;
    });
  });

  test.afterEach(async () => {
    await getHost().executeHostCommand("process/stop", { appId });
  });

  const sent = () =>
    getHost().electronApp?.evaluate(
      () =>
        (globalThis as typeof globalThis & { __fieldRules: FieldRulesFixture })
          .__fieldRules.sent,
    );

  const openAmount = async (): Promise<ElectronPage> => {
    const page = await getHost().launchApp(appId);
    await page.getByRole("button", { name: "Field rules" }).click();
    const amount = page.getByLabel("Amount", { exact: true });
    await expect(amount).toHaveValue("2");
    return page;
  };

  /** Replaces the field's text key by key, then leaves the field. */
  const typeAmount = async (page: ElectronPage, text: string) => {
    const amount = page.getByLabel("Amount", { exact: true });
    await amount.fill("");
    await amount.pressSequentially(text);
    await amount.blur();
  };

  for (const [text, value] of [
    ["1.05", 1.05],
    ["-5", -5],
  ] as const) {
    test(`sends ${text} as the operator types it`, async () => {
      const page = await openAmount();
      await typeAmount(page, text);
      await expect.poll(sent).toEqual([value]);
      await expect(page.getByLabel("Amount", { exact: true })).toHaveValue(
        text,
      );
    });
  }

  test("keeps text that is not a number and asks for a number", async () => {
    const page = await openAmount();
    await typeAmount(page, "1e");
    await expect(page.getByText("Enter a number.")).toBeVisible();
    expect(await sent()).toEqual([]);
  });
});
