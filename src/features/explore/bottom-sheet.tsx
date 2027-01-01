import BottomSheetBase, {
  BottomSheetFlatList,
  BottomSheetScrollView,
  type BottomSheetHandleProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type FlatList, type ScrollView } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { radius, space, useTheme } from '@/theme';

export type Snap = 'peek' | 'half' | 'full';

/** Scroll containers that hand their gesture over to the sheet. */
export const SheetFlatList = BottomSheetFlatList as unknown as typeof FlatList;
export const SheetScrollView = BottomSheetScrollView as unknown as typeof ScrollView;

/** Height of the collapsed sheet: the grabber and the header. */
export const PEEK_HEIGHT = 88;
const ORDER: Snap[] = ['peek', 'half', 'full'];

type Props = {
  snap: Snap;
  onSnapChange: (snap: Snap) => void;
  /** Space kept free above the fully opened sheet. */
  topInset: number;
  /** Receives the sheet's top edge, so floating controls can ride along. */
  animatedPosition: SharedValue<number>;
  /** Always visible; dragging it moves the sheet. */
  header: ReactNode;
  children: ReactNode;
};

/**
 * A three-position bottom sheet that can be dragged from anywhere. Lists inside
 * scroll once the sheet is fully open and pull it down again from their top.
 */
export function BottomSheet({
  snap,
  onSnapChange,
  topInset,
  animatedPosition,
  header,
  children,
}: Props) {
  const theme = useTheme();
  const sheet = useRef<BottomSheetBase>(null);
  const snapPoints = useMemo(() => [PEEK_HEIGHT, '50%', '100%'], []);
  const index = ORDER.indexOf(snap);
  /** The position the sheet reported last, to tell drags from requests. */
  const current = useRef(index);

  useEffect(() => {
    if (current.current === index) return;
    current.current = index;
    sheet.current?.snapToIndex(index);
  }, [index]);

  const handle = useCallback(
    (props: BottomSheetHandleProps) => (
      <Handle {...props} onPress={() => onSnapChange(ORDER[(index + 1) % ORDER.length])} />
    ),
    [index, onSnapChange],
  );

  return (
    <BottomSheetBase
      ref={sheet}
      index={index}
      snapPoints={snapPoints}
      topInset={topInset}
      enableDynamicSizing={false}
      enableOverDrag={false}
      animatedPosition={animatedPosition}
      keyboardBehavior="extend"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      handleComponent={handle}
      onChange={(next) => {
        if (next < 0 || next === current.current) return;
        current.current = next;
        onSnapChange(ORDER[next]);
      }}
      style={[styles.sheet, { boxShadow: theme.shadow }]}
      backgroundStyle={{ backgroundColor: theme.surface, borderRadius: radius.l }}>
      <View style={styles.header}>{header}</View>
      {children}
    </BottomSheetBase>
  );
}

function Handle({ onPress }: BottomSheetHandleProps & { onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={t('app.explore.resizePanel')}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={onPress}
      style={styles.handle}>
      <View style={[styles.grabber, { backgroundColor: theme.textMuted }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { borderRadius: radius.l },
  handle: { alignItems: 'center', paddingTop: space.s, paddingBottom: space.s },
  grabber: { width: 36, height: 4, borderRadius: 2, opacity: 0.4 },
  header: { paddingHorizontal: space.l, paddingBottom: space.s, height: PEEK_HEIGHT - 20 },
});
