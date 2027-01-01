/**
 * React Native's inverted list scrolls the wrong way with a mouse wheel in browsers,
 * so the web build uses a CSS column-reverse scroller, which starts at the bottom.
 */
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ComponentRef,
} from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { space } from '@/theme';

import type { MessageListProps } from './message-list';

export type { MessageListHandle, MessageListProps } from './message-list';

const AWAY = 200;
const NEAR_START = 400;

export function MessageList<T>({
  ref,
  data,
  keyExtractor,
  renderItem,
  header,
  onStartReached,
  onAwayChange,
}: MessageListProps<T>) {
  const node = useRef<ComponentRef<typeof View>>(null);
  const scroller = () => node.current as unknown as HTMLElement | null;
  const away = useRef(false);
  const measured = useRef<{ height: number; newest?: string }>({ height: 0 });
  const callbacks = useRef({ onStartReached, onAwayChange });

  // With column-reverse, 0 is the bottom and scrolling up goes negative.
  const check = () => {
    const element = scroller();
    if (!element) return;
    if (element.scrollHeight - element.clientHeight + element.scrollTop < NEAR_START) {
      callbacks.current.onStartReached();
    }
    const next = element.scrollTop < -AWAY;
    if (next !== away.current) {
      away.current = next;
      callbacks.current.onAwayChange(next);
    }
  };

  useImperativeHandle(
    ref,
    () => ({ toLatest: () => scroller()?.scrollTo({ top: 0, behavior: 'smooth' }) }),
    [],
  );

  useEffect(() => {
    const element = scroller();
    if (!element) return;
    // Position is kept below instead; both together would move it twice.
    element.style.setProperty('overflow-anchor', 'none');
    element.addEventListener('scroll', check, { passive: true });
    return () => element.removeEventListener('scroll', check);
  });

  useLayoutEffect(() => {
    callbacks.current = { onStartReached, onAwayChange };
    const element = scroller();
    if (!element) return;
    const newest = data.length > 0 ? keyExtractor(data[0]) : undefined;
    const grown = element.scrollHeight - measured.current.height;
    const arrived = newest !== measured.current.newest;
    // New messages below must not push away what is being read.
    if (arrived && measured.current.newest && element.scrollTop < -8 && grown > 0) {
      element.scrollTop -= grown;
    }
    measured.current = { height: element.scrollHeight, newest };
  });

  // A page too short to scroll would never ask for older messages.
  useEffect(check, [data.length]);

  return (
    <View ref={node} tabIndex={0} style={[styles.scroller, SCROLL]}>
      <View style={styles.content}>
        {header}
        {[...data].reverse().map((item) => (
          <View key={keyExtractor(item)}>{renderItem(item)}</View>
        ))}
      </View>
    </View>
  );
}

const SCROLL = {
  overflowY: 'auto',
  overflowX: 'hidden',
  flexDirection: 'column-reverse',
} as unknown as ViewStyle;

const styles = StyleSheet.create({
  scroller: { flex: 1 },
  content: {
    flexShrink: 0,
    paddingVertical: space.s,
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
  },
});
