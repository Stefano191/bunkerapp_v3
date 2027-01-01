import { View, type ViewProps, type ViewStyle } from 'react-native';

import { radius, useTheme } from '@/theme';

const BLUR = { backdropFilter: 'blur(22px) saturate(170%)' } as ViewStyle;

/** A floating frosted-glass panel. */
export function Surface({ style, ...props }: ViewProps) {
  const theme = useTheme();
  return (
    <View
      {...props}
      style={[
        {
          borderRadius: radius.l,
          borderWidth: 1,
          borderColor: theme.border,
          backgroundColor: theme.glass,
          boxShadow: theme.shadow,
        },
        BLUR,
        style,
      ]}
    />
  );
}
