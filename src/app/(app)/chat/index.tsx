import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { ListPane } from '@/features/chat/list-pane';
import { closeChat, IconButton } from '@/features/chat/parts';
import { space, useTheme, WIDE_BREAKPOINT } from '@/theme';

export default function ChatIndex() {
  const { t } = useTranslation();
  const theme = useTheme();
  const wide = useWindowDimensions().width >= WIDE_BREAKPOINT;
  if (!wide) return <ListPane />;

  // The list is beside this; here only a choice is awaited.
  return (
    <View style={styles.empty}>
      <IconButton
        icon="close"
        label={t('app.common.close')}
        onPress={closeChat}
        style={styles.close}
      />
      <View style={[styles.well, { backgroundColor: theme.surfaceMuted }]}>
        <Icon name="chat" color={theme.accent} size={44} />
      </View>
      <AppText variant="title">{t('app.chat.selectChat')}</AppText>
      <AppText muted style={styles.text}>
        {t('app.chat.selectChatHint')}
      </AppText>
      <View style={styles.buttons}>
        <Button
          variant="primary"
          icon="compose"
          label={t('app.chat.newChat')}
          onPress={() => router.push('/chat/new')}
        />
        <Button
          icon="lifebuoy"
          label={t('chat.groups.get_help')}
          onPress={() => router.push({ pathname: '/chat/new', params: { type: 'support' } })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.m, padding: space.xl },
  close: { position: 'absolute', top: space.s, right: space.s },
  well: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  text: { textAlign: 'center', maxWidth: 380 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s },
});
