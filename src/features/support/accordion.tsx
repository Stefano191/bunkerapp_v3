import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { Card } from '@/components/page';
import { space, TOUCH_TARGET, useTheme } from '@/theme';

type Props = {
  title: string;
  subtitle?: string;
  /** Called each time the section is opened. */
  onOpen?: () => void;
  children: ReactNode;
};

export function Accordion({ title, subtitle, onOpen, children }: Props) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        style={styles.header}
        onPress={() => {
          setOpen(!open);
          if (!open) onOpen?.();
        }}>
        <View style={styles.titles}>
          <AppText style={styles.title}>{title}</AppText>
          {subtitle && (
            <AppText variant="small" muted>
              {subtitle}
            </AppText>
          )}
        </View>
        <Icon name={open ? 'collapse' : 'expand'} color={theme.textMuted} />
      </Pressable>
      {open && <View style={styles.body}>{children}</View>}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, gap: 0 },
  header: {
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.l,
  },
  titles: { flex: 1 },
  title: { fontWeight: '700' },
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
});
