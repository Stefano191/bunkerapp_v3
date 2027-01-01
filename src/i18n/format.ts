import { i18n, type LanguageCode } from './instance';

/** Regional format used for numbers, route instructions and speech. */
export const LOCALES: Record<LanguageCode, string> = {
  en: 'en-US',
  nl: 'nl-NL',
  de: 'de-DE',
  fr: 'fr-FR',
  pl: 'pl-PL',
  ru: 'ru-RU',
  no: 'nb-NO',
  es: 'es-ES',
  it: 'it-IT',
  pt: 'pt-PT',
  sv: 'sv-SE',
  da: 'da-DK',
  fi: 'fi-FI',
  el: 'el-GR',
  cs: 'cs-CZ',
  hu: 'hu-HU',
  ro: 'ro-RO',
  bg: 'bg-BG',
  hr: 'hr-HR',
  sk: 'sk-SK',
  sl: 'sl-SI',
};

export const appLocale = () => LOCALES[i18n.language as LanguageCode] ?? 'en-US';

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions) =>
  value.toLocaleString(appLocale(), options);

/** Metre and kilometre symbols for the languages that do not write them in Latin letters. */
export function distanceUnits(): { m: string; km: string } {
  if (i18n.language === 'ru' || i18n.language === 'bg') return { m: 'м', km: 'км' };
  if (i18n.language === 'el') return { m: 'μ.', km: 'χλμ' };
  return { m: 'm', km: 'km' };
}
