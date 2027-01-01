/** The translation instance. Free of storage, so data modules and tests can use it. */
// Android and iOS lack Intl.PluralRules, which languages such as Polish need.
import 'intl-pluralrules';

import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

// The same translations as the existing web app (git submodule).
import { finalLanguagesObject } from '../../bunkerapp_package/web_locales/web_locales';

import bg from './locales/bg.json';
import cs from './locales/cs.json';
import da from './locales/da.json';
import de from './locales/de.json';
import el from './locales/el.json';
import en from './locales/en.json';
import es from './locales/es.json';
import fi from './locales/fi.json';
import fr from './locales/fr.json';
import hr from './locales/hr.json';
import hu from './locales/hu.json';
import it from './locales/it.json';
import nl from './locales/nl.json';
import no from './locales/no.json';
import pl from './locales/pl.json';
import pt from './locales/pt.json';
import ro from './locales/ro.json';
import ru from './locales/ru.json';
import sk from './locales/sk.json';
import sl from './locales/sl.json';
import sv from './locales/sv.json';

export type LanguageCode = keyof typeof finalLanguagesObject;
export const LANGUAGES = Object.keys(finalLanguagesObject) as LanguageCode[];

/** This app's own texts, plus corrections to the shared ones. */
const OWN: Record<LanguageCode, object> = {
  bg, cs, da, de, el, en, es, fi, fr, hr, hu, it, nl, no, pl, pt, ro, ru, sk, sl, sv,
};

type Tree = { [key: string]: unknown };

const merge = (base: Tree, own: Tree): Tree =>
  Object.entries(own).reduce<Tree>(
    (result, [key, value]) => {
      const current = result[key];
      result[key] =
        typeof value === 'object' && value !== null && typeof current === 'object'
          ? merge(current as Tree, value as Tree)
          : value;
      return result;
    },
    { ...base },
  );

const resources = Object.fromEntries(
  LANGUAGES.map((code) => [
    code,
    { translation: merge(finalLanguagesObject[code].translation as Tree, OWN[code] as Tree) },
  ]),
);

export const supported = (code: string | null | undefined): code is LanguageCode =>
  (LANGUAGES as string[]).includes(code ?? '');

export function deviceLanguage(): LanguageCode {
  for (const { languageCode } of getLocales()) {
    // Devices report Norwegian as Bokmål or Nynorsk.
    const code = languageCode === 'nb' || languageCode === 'nn' ? 'no' : languageCode;
    if (supported(code)) return code;
  }
  return 'en';
}

const i18n = createInstance();
i18n.use(initReactI18next).init({
  resources,
  lng: deviceLanguage(),
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
});

export { i18n };
