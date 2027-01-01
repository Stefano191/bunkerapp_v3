import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { radius, space, useTheme } from '@/theme';

import { AppText } from './app-text';
import { Button } from './button';

type Props = {
  message: string;
  action?: { label: string; onPress: () => void };
  onDismiss?: () => void;
};

export function Banner({ message, action, onDismiss }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      role="status"
      style={[styles.banner, { backgroundColor: theme.warningBackground }]}>
      <AppText variant="small" style={[styles.message, { color: theme.warningText }]}>
        {message}
      </AppText>
      {action && <Button label={action.label} onPress={action.onPress} />}
      {onDismiss && (
        <Button label={t('app.common.dismissMessage')} icon="close" iconOnly onPress={onDismiss} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    padding: space.s,
    paddingLeft: space.m,
    borderRadius: radius.m,
  },
  message: { flex: 1 },
});
