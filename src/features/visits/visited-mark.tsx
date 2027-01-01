/** Says that this place now counts as visited. */
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { radius, space, useTheme } from '@/theme';

export function VisitedMark() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Animated.View entering={ZoomIn.delay(250)}>
      <View style={[styles.mark, { backgroundColor: theme.surfaceMuted }]}>
        <Icon name="visited" color={theme.accent} size={16} />
        <AppText variant="small" style={[styles.text, { color: theme.accent }]}>
          {t('app.actions.visited')}
        </AppText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.s,
    paddingVertical: 2,
    borderRadius: radius.m,
  },
  text: { fontWeight: '700' },
});
