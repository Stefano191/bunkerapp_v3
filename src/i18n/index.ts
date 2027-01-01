import AsyncStorage from '@react-native-async-storage/async-storage';

import { i18n, supported, type LanguageCode } from './instance';

export { i18n, LANGUAGES, type LanguageCode } from './instance';

const STORAGE_KEY = 'historicalwartracker.language';

function markDocument(code: string) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = code === 'no' ? 'nb' : code;
  }
}

markDocument(i18n.language);
i18n.on('languageChanged', markDocument);

AsyncStorage.getItem(STORAGE_KEY)
  .then((saved) => {
    if (supported(saved) && saved !== i18n.language) return i18n.changeLanguage(saved);
  })
  .catch(() => undefined);

export async function setLanguage(code: LanguageCode) {
  await i18n.changeLanguage(code);
  await AsyncStorage.setItem(STORAGE_KEY, code);
}

export default i18n;
