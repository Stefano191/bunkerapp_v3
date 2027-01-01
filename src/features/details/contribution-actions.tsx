import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { goTo } from '@/features/contributions/common';
import { space } from '@/theme';

/** Contribution actions for a place that exists on bunkerapp.nl. */
export function ContributionActions({ locationId }: { locationId: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Button
        label={t('uploader.title')}
        icon="addPhoto"
        pill
        variant="primary"
        onPress={() => goTo(`/upload/${locationId}`)}
        style={styles.action}
      />
      <Button
        label={t('location_popup.information.report_fault.report')}
        icon="report"
        pill
        onPress={() => goTo(`/report/${locationId}`)}
        style={styles.action}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  action: { flexGrow: 1 },
});
