/** The pin of a new place, drawn with views. */
import { StyleSheet, View } from 'react-native';

import { HANDLE_LOOKS } from './drawing';

const look = HANDLE_LOOKS.pin;

export function PinShape() {
  return (
    // Android draws a marker from this view, so it must not be optimised away.
    <View collapsable={false} style={styles.pin}>
      <View style={styles.head}>
        <View style={styles.dot} />
      </View>
      <View style={styles.stem} />
    </View>
  );
}

/** A pin that stays at one point of the screen while the map moves underneath. */
export function FloatingPin({ at: [x, y] }: { at: readonly number[] }) {
  return (
    <View
      aria-hidden
      testID="floating-pin"
      style={[styles.floating, { left: x - look.touch / 2, top: y - look.height }]}>
      <PinShape />
    </View>
  );
}

const styles = StyleSheet.create({
  floating: { position: 'absolute', pointerEvents: 'none' },
  pin: { width: look.touch, height: look.height, alignItems: 'center' },
  head: {
    width: look.size,
    height: look.size,
    borderRadius: look.size / 2,
    borderWidth: 3,
    borderColor: look.border,
    backgroundColor: look.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: look.border },
  stem: {
    width: 8,
    height: look.height - look.size,
    backgroundColor: look.fill,
    borderColor: look.border,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
  },
});
