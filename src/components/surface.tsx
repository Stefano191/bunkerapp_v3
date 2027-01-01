import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { radius, useTheme } from '@/theme';

/**
 * A floating panel: Liquid Glass where the OS has it, otherwise solid. Without a
 * real blur, translucent panels let map labels show through the text.
 */
export function Surface({ style, ...props }: ViewProps) {
  const theme = useTheme();
  const liquid = isLiquidGlassAvailable();
  const Component = liquid ? GlassView : View;
  return (
    <Component
      {...props}
      style={[
        styles.surface,
        {
          borderColor: theme.border,
          boxShadow: theme.shadow,
          backgroundColor: liquid ? 'transparent' : theme.surface,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  surface: { borderRadius: radius.l, borderWidth: StyleSheet.hairlineWidth },
});
