import type { I18nCommonTranslations } from "@edenapp/babel/generated/i18n";
import { getLocalizedValue, setupI18n } from "@edenapp/babel/solid";
import type { InferTranslations } from "@edenapp/babel/types";
import { en } from "./locales/en";
import { pl } from "./locales/pl";

type AllTranslations = I18nCommonTranslations & InferTranslations<typeof en>;

export const { t, locale, initLocale } = setupI18n<AllTranslations>({
  resources: {
    en: { translation: en },
    pl: { translation: pl },
  },
});

/** A manifest text in the user's language. */
export const localized = (text: string | Record<string, string> | undefined) =>
  getLocalizedValue(text, locale());
