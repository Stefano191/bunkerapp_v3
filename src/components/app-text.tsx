import { StyleSheet, Text, type TextProps } from 'react-native';

import { useTheme } from '@/theme';

type Variant = 'title' | 'heading' | 'body' | 'small';

type Props = TextProps & { variant?: Variant; muted?: boolean };

export function AppText({ variant = 'body', muted, style, ...props }: Props) {
  const theme = useTheme();
  return (
    <Text
      accessibilityRole={variant === 'title' || variant === 'heading' ? 'header' : undefined}
      {...props}
      style={[{ color: muted ? theme.textMuted : theme.text }, styles[variant], style]}
    />
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
});
