import { createEdenI18n } from "@edenapp/babel";
import type { I18nCommonTranslations } from "@edenapp/babel/common";
import type { InferTranslations, TranslateFn } from "@edenapp/babel/types";
import * as eden from "@edenapp/client";
import { en } from "./locales/en";
import { pl } from "./locales/pl";

type Translations = I18nCommonTranslations & InferTranslations<typeof en>;

const i18n = createEdenI18n({
  resources: { en: { translation: en }, pl: { translation: pl } },
});
let translate: (key: string, args?: Record<string, unknown>) => string = (
  key,
) => key;
let currentLocale = "en";

export const locale = (): string => currentLocale;

export const t: TranslateFn<Translations> = ((
  key: string,
  args?: Record<string, unknown>,
) => translate(key, args)) as TranslateFn<Translations>;

/** Load the system language; `onChange` runs when the user changes it. */
export async function initLocale(onChange: () => void): Promise<void> {
  const instance = await i18n;
  translate = (key, args) => instance.t(key, args);
  const apply = async (next: string) => {
    await instance.changeLanguage(next);
    currentLocale = next;
  };
  try {
    await eden.i18n.subscribe("locale-changed", (event) => {
      void apply(event.locale).then(onChange);
    });
    await apply((await eden.i18n.getLocale()).locale);
  } catch (error) {
    console.error("Failed to load the system language:", error);
  }
}
