/**
 * The routing service writes the turn instructions. These are the few sentences
 * the app adds itself.
 */
import type { TFunction } from 'i18next';

export function phrases(t: TFunction, formatNumber: (value: number) => string) {
  return {
    withDistance(metres: number, sentence: string): string {
      // "Turn left" continues the sentence; "A9 …" keeps its capital.
      const rest = /^\p{Lu}\p{Ll}/u.test(sentence)
        ? sentence[0].toLowerCase() + sentence.slice(1)
        : sentence;
      const step = metres < 100 ? 10 : 50;
      const [key, value] =
        metres < 950
          ? (['app.voice.metres', Math.round(metres / step) * step] as const)
          : (['app.voice.kilometres', Math.round(metres / 100) / 10] as const);
      return t(key, { count: value, number: formatNumber(value), sentence: rest });
    },
    rerouting: t('app.voice.rerouting'),
    onFoot: t('app.voice.onFoot'),
    arrived: t('app.voice.arrived'),
  };
}
