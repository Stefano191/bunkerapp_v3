import en from '@/i18n/locales/en.json';
import { i18n, LANGUAGES } from '@/i18n/instance';

/** Flat `key -> text`, with plural forms collapsed onto their base key. */
function flatten(tree: object, prefix = ''): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const [key, value] of Object.entries(tree)) {
    const full = prefix + key;
    if (typeof value === 'object') {
      for (const [k, v] of flatten(value, `${full}.`)) result.set(k, v);
    } else {
      const base = full.replace(/_(zero|one|two|few|many|other)$/, '');
      result.set(base, [...(result.get(base) ?? []), String(value)]);
    }
  }
  return result;
}

const placeholders = (texts: string[]) =>
  [...new Set(texts.flatMap((text) => text.match(/{{\w+}}/g) ?? []))].sort();

const english = flatten(en.app);

test.each(LANGUAGES)('%s translates every app text with the same placeholders', (language) => {
  const own = flatten(i18n.getResourceBundle(language, 'translation').app);
  expect([...own.keys()].sort()).toEqual([...english.keys()].sort());
  for (const [key, texts] of english) {
    // A singular form may leave the number out ("one photo").
    const expected = placeholders(texts).filter((p) => p !== '{{count}}');
    const actual = placeholders(own.get(key)!).filter((p) => p !== '{{count}}');
    expect([key, actual]).toEqual([key, expected]);
  }

  const t = i18n.getFixedT(language);
  for (const count of [0, 1, 2, 5, 22, 1.5]) {
    expect(t('app.upload.submit', { count })).not.toMatch(/app\.upload|{{/);
  }
});
