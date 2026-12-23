import i18next, { type InitOptions, type i18n } from "i18next";
import { commonTranslations } from "./common.js";

export interface EdenI18nConfig {
  debug?: boolean;
  fallbackLng?: string;
  resources?: InitOptions["resources"];
}

/**
 * Creates and initializes an i18next instance for Eden apps.
 * Adds the common translations; the app's own resources win over them.
 */
export async function createEdenI18n(
  config: EdenI18nConfig = {},
): Promise<i18n> {
  const instance = i18next.createInstance();

  // Basic structure with app resources
  const resources = config.resources || {};

  // Initialize with app resources first
  await instance.init({
    lng: "en",
    fallbackLng: config.fallbackLng || "en",
    debug: config.debug || false,
    resources,
    interpolation: {
      escapeValue: false,
      // Eden locale strings use single-brace placeholders, e.g. "{name}".
      prefix: "{",
      suffix: "}",
    },
    partialBundledLanguages: true,
  });

  for (const [locale, translations] of Object.entries(commonTranslations)) {
    instance.addResourceBundle(
      locale,
      "translation",
      translations,
      true,
      false,
    );
  }

  return instance;
}

/**
 * Get a localized value from a string or localized object.
 *
 * @param value - The value to localize (string or { en: "Files", pl: "Pliki" })
 * @param currentLocale - The current locale (defaults to "en")
 * @returns The localized string
 */
export function getLocalizedValue(
  value: string | Record<string, string> | undefined,
  currentLocale: string = "en",
): string {
  if (!value) return "";
  if (typeof value === "string") {
    return value;
  }
  return value[currentLocale] || value.en || Object.values(value)[0] || "";
}
