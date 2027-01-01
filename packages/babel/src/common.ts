import { commonEn } from "./locales/en.js";
import { commonPl } from "./locales/pl.js";
import type { InferTranslations } from "./types.js";

/** Shared Eden labels, by locale. */
export const commonTranslations = { en: commonEn, pl: commonPl };

/** The keys of the shared labels and the arguments each one takes. */
export type I18nCommonTranslations = InferTranslations<typeof commonEn>;

/** Union type of all common translation keys. */
export type I18nCommonKey = keyof I18nCommonTranslations;
