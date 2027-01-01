import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { builderStore, countryLabel, countrySearchText, plainName } from '@/domain/countries';

/** The builders to choose from, by name in the user's language. */
export function useBuilders(query = '') {
  const { t, i18n } = useTranslation();
  const codes = useSyncExternalStore(builderStore.subscribe, builderStore.get, builderStore.get);
  const wanted = plainName(query);
  return codes
    .map((code) => ({ code, label: countryLabel(code, t, i18n.language) }))
    .filter(
      ({ code, label }) =>
        !wanted || countrySearchText(code, label, i18n.language).includes(wanted),
    )
    .sort((a, b) => a.label.localeCompare(b.label, i18n.language));
}
